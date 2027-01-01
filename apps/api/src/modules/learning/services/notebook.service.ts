import { PDFDocument, rgb, StandardFonts, PDFFont, PDFPage } from 'pdf-lib';
import { supabase, pool } from '../../../config/database';
import logger from '../../../config/logger';
import { MockTestService } from './mock-test.service';
import { HighlightsService } from './highlights.service';
import { CourseAccessService } from './courseAccess.service';
import { isMissingObject } from './learningGate.service';

export class NotebookService {
    static async getChapterNotes(userId: string, chapterId: string) {
        const chapter = await pool.query('SELECT course_id FROM public.chapters WHERE id = $1', [chapterId]);
        const courseId = chapter.rows[0]?.course_id;
        if (!courseId) return { content: '', updated_at: null };
        const access = await CourseAccessService.loadCourse(courseId);
        if (!access || !(await CourseAccessService.canSeeCourse(userId, access))) {
            throw new Error('Course not found');
        }
        try {
            const { rows } = await pool.query(
                'SELECT content, updated_at FROM public.chapter_notes WHERE user_id = $1 AND chapter_id = $2',
                [userId, chapterId]
            );
            return { content: rows[0]?.content || '', updated_at: rows[0]?.updated_at || null };
        } catch (error) {
            // chapter_notes may not exist yet on an older database: no notes.
            if (isMissingObject(error)) return { content: '', updated_at: null };
            logger.error('Get chapter notes error:', { userId, chapterId, error });
            throw new Error('Failed to fetch chapter notes');
        }
    }

    static async saveChapterNotes(userId: string, chapterId: string, content: string) {
        const chapterResult = await pool.query(
            'SELECT course_id FROM public.chapters WHERE id = $1',
            [chapterId]
        );
        const courseId = chapterResult.rows[0]?.course_id;
        if (!courseId) {
            throw new Error('Chapter not found');
        }
        const access = await CourseAccessService.loadCourse(courseId);
        if (!access || !(await CourseAccessService.canSeeCourse(userId, access))) {
            throw new Error('Course not found');
        }

        try {
            const { rows } = await pool.query(
                `INSERT INTO public.chapter_notes (user_id, chapter_id, course_id, content, updated_at)
                 VALUES ($1, $2, $3, $4, now())
                 ON CONFLICT (user_id, chapter_id) DO UPDATE SET content = EXCLUDED.content, updated_at = now()
                 RETURNING content, updated_at`,
                [userId, chapterId, courseId, content]
            );
            return rows[0];
        } catch (error) {
            if (isMissingObject(error)) throw new Error('Notes are not available yet');
            logger.error('Save chapter notes error:', { userId, chapterId, error });
            throw new Error('Failed to save chapter notes');
        }
    }

    /**
     * Appends a highlighted excerpt from a doc step (or the whole doc) into the
     * learner's chapter notes as a quoted block. Gated behind notebook_edit_access.
     */
    static async appendChapterHighlight(userId: string, chapterId: string, text: string, sourceTitle?: string) {
        const trimmed = text.trim();
        if (!trimmed) {
            throw new Error('Nothing to add');
        }

        const existing = await NotebookService.getChapterNotes(userId, chapterId);
        const heading = sourceTitle ? `**From "${sourceTitle}":**\n` : '';
        const block = `\n\n${heading}> ${trimmed.replace(/\n/g, '\n> ')}\n`;
        const nextContent = `${existing.content}${block}`;

        return NotebookService.saveChapterNotes(userId, chapterId, nextContent);
    }

    /**
     * Derives a short auto-summary and any embedded image URLs from a doc
     * step's markdown, so the notebook gets useful content with zero learner effort.
     */
    private static summarizeDoc(markdown: string): { summary: string; images: string[] } {
        const images: string[] = [];
        const imageRe = /!\[[^\]]*\]\((\S+?)\)/g;
        let match: RegExpExecArray | null;
        while ((match = imageRe.exec(markdown)) !== null) {
            images.push(match[1]);
        }

        const plainText = markdown
            .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
            .replace(/\[([^\]]*)\]\([^)]+\)/g, '$1')
            .replace(/[#*_`>]/g, '')
            .replace(/\r/g, '')
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .join(' ');

        const summary = plainText.length > 320 ? `${plainText.slice(0, 317).trimEnd()}…` : plainText;

        return { summary, images: images.slice(0, 4) };
    }

    /**
     * Aggregates everything a learner has produced in a course — per-chapter notes,
     * quiz scores, and submitted task responses — into one notebook, page per chapter.
     */
    static async getCourseNotebook(userId: string, courseIdOrSlug: string) {
        const access = await CourseAccessService.loadCourse(courseIdOrSlug);
        if (!access || !(await CourseAccessService.canSeeCourse(userId, access))) {
            throw new Error('Course not found');
        }
        const courseId = access.id;
        const courseResult = await pool.query(
            'SELECT id, title, slug FROM public.courses WHERE id = $1',
            [courseId]
        );
        const course = courseResult.rows[0];
        if (!course) {
            throw new Error('Course not found');
        }

        const chaptersResult = await pool.query(
            'SELECT id, chapter_number, title, topic_tag FROM public.chapters WHERE course_id = $1 ORDER BY chapter_number ASC',
            [courseId]
        );
        const chapters = chaptersResult.rows;
        const chapterIds = chapters.map((c) => c.id);

        const [progressResult, notesResult, docStepsResult, userResult] = await Promise.all([
            chapterIds.length
                ? pool.query(
                      'SELECT * FROM public.user_chapter_progress WHERE user_id = $1 AND chapter_id = ANY($2)',
                      [userId, chapterIds]
                  )
                : Promise.resolve({ rows: [] }),
            chapterIds.length
                ? pool
                      .query(
                          'SELECT chapter_id, content, updated_at FROM public.chapter_notes WHERE user_id = $1 AND chapter_id = ANY($2)',
                          [userId, chapterIds]
                      )
                      // chapter_notes may not exist yet on an older database: the notebook still works.
                      .catch((err) => {
                          if (isMissingObject(err)) return { rows: [] as any[] };
                          throw err;
                      })
                : Promise.resolve({ rows: [] as any[] }),
            chapterIds.length
                ? pool.query(
                      `SELECT DISTINCT ON (chapter_id) chapter_id, content
                       FROM public.steps
                       WHERE chapter_id = ANY($1) AND type = 'doc'
                       ORDER BY chapter_id, step_number ASC`,
                      [chapterIds]
                  )
                : Promise.resolve({ rows: [] }),
            pool.query('SELECT full_name FROM public.users WHERE id = $1', [userId]),
        ]);
        const highlightsByChapter = await HighlightsService.listForCourse(userId, chapterIds);

        const progressByChapter = new Map<string, any>();
        progressResult.rows.forEach((row: any) => progressByChapter.set(row.chapter_id, row));

        const notesByChapter = new Map<string, any>();
        notesResult.rows.forEach((row: any) => notesByChapter.set(row.chapter_id, row));

        const docByChapter = new Map<string, { summary: string; images: string[] }>();
        docStepsResult.rows.forEach((row: any) => {
            const markdown = row.content?.doc_md;
            if (typeof markdown === 'string' && markdown.trim()) {
                docByChapter.set(row.chapter_id, NotebookService.summarizeDoc(markdown));
            }
        });

        const engagedStatuses = new Set(['IN_PROGRESS', 'COMPLETED']);

        const entries = chapters.map((chapter) => {
            const progress = progressByChapter.get(chapter.id);
            const notes = notesByChapter.get(chapter.id);
            const doc = engagedStatuses.has(progress?.status) ? docByChapter.get(chapter.id) : undefined;

            return {
                chapter_id: chapter.id,
                chapter_number: chapter.chapter_number,
                title: chapter.title,
                topic_tag: chapter.topic_tag || null,
                status: progress?.status || 'LOCKED',
                completed_at: progress?.completed_at || null,
                notes: notes?.content || '',
                notes_updated_at: notes?.updated_at || null,
                doc_summary: doc?.summary || null,
                doc_images: doc?.images || [],
                quiz_score: progress?.quiz_score ?? null,
                quiz_attempts: progress?.quiz_attempts ?? 0,
                quiz_answers: Array.isArray(progress?.quiz_answers) ? progress.quiz_answers : [],
                task_response: progress?.task_response || null,
                task_submitted_at: progress?.task_submitted_at || null,
                highlights: (highlightsByChapter.get(chapter.id) || []).map((h) => ({
                    id: h.id, text: h.text, color: h.color, created_at: h.created_at,
                })),
            };
        });

        const completedCount = entries.filter((e) => e.status === 'COMPLETED').length;
        const mockTest = await MockTestService.getLatestMockTest(userId, courseId);
        const hasContent =
            entries.some((e) => e.notes || e.task_response || e.quiz_score || e.highlights.length) || Boolean(mockTest);

        return {
            course: { id: course.id, title: course.title, slug: course.slug },
            learner_name: userResult.rows[0]?.full_name || 'Learner',
            generated_at: new Date().toISOString(),
            total_chapters: chapters.length,
            completed_chapters: completedCount,
            has_content: hasContent,
            mock_test: mockTest,
            entries,
        };
    }

    /**
     * Renders the notebook as a branded, watermarked PDF and uploads it to
     * the shared 'certificates' storage bucket under a notebooks/ prefix.
     * Gated behind the notebook_pdf_export entitlement at the route level.
     */
    static async exportCourseNotebookPdf(userId: string, courseId: string) {
        const notebook = await NotebookService.getCourseNotebook(userId, courseId);
        const pdfBytes = await NotebookService.renderNotebookPdf(notebook);

        const bucket = process.env.NOTEBOOKS_STORAGE_BUCKET || 'notebooks';
        const fileName = `notebooks/${userId}/${courseId}-${Date.now()}.pdf`;
        const { error: uploadError } = await supabase.storage
            .from(bucket)
            .upload(fileName, pdfBytes, { contentType: 'application/pdf', upsert: true });

        if (uploadError) {
            logger.error('Notebook PDF upload failed:', uploadError);
            throw new Error('Failed to generate notebook PDF');
        }

        const { data: signed, error: signError } = await supabase.storage.from(bucket).createSignedUrl(fileName, 3600);
        if (signError || !signed?.signedUrl) {
            logger.error('Notebook PDF signing failed:', signError);
            throw new Error('Failed to generate notebook PDF');
        }

        return { url: signed.signedUrl, generated_at: notebook.generated_at };
    }

    private static async renderNotebookPdf(notebook: Awaited<ReturnType<typeof NotebookService.getCourseNotebook>>) {
        const doc = await PDFDocument.create();
        const helvetica = await doc.embedFont(StandardFonts.Helvetica);
        const helveticaBold = await doc.embedFont(StandardFonts.HelveticaBold);

        const pageSize: [number, number] = [595, 842]; // A4 portrait
        const margin = 56;

        const drawWatermark = (page: PDFPage) => {
            const { width } = page.getSize();
            const footer = 'Learning Haven — learningHaven.app';
            const footerWidth = helvetica.widthOfTextAtSize(footer, 9);
            page.drawText(footer, {
                x: (width - footerWidth) / 2,
                y: 28,
                size: 9,
                font: helvetica,
                color: rgb(0.6, 0.6, 0.6),
            });
        };

        // Cover page
        const cover = doc.addPage(pageSize);
        const { width, height } = cover.getSize();
        cover.drawRectangle({ x: 0, y: 0, width, height, color: rgb(0.98, 0.97, 0.95) });
        cover.drawRectangle({
            x: 24, y: 24, width: width - 48, height: height - 48,
            borderColor: rgb(0.85, 0.65, 0.13), borderWidth: 2,
        });
        const brand = 'LEARNING HAVEN';
        cover.drawText(brand, {
            x: (width - helveticaBold.widthOfTextAtSize(brand, 16)) / 2,
            y: height - 120, size: 16, font: helveticaBold, color: rgb(0.85, 0.65, 0.13),
        });
        const title = 'My Notebook';
        cover.drawText(title, {
            x: (width - helveticaBold.widthOfTextAtSize(title, 30)) / 2,
            y: height - 200, size: 30, font: helveticaBold, color: rgb(0.15, 0.15, 0.15),
        });
        const courseTitle = notebook.course.title;
        cover.drawText(courseTitle, {
            x: (width - helvetica.widthOfTextAtSize(courseTitle, 16)) / 2,
            y: height - 240, size: 16, font: helvetica, color: rgb(0.35, 0.35, 0.35),
        });
        const learnerLine = `${notebook.learner_name} • ${notebook.completed_chapters}/${notebook.total_chapters} chapters completed`;
        cover.drawText(learnerLine, {
            x: (width - helvetica.widthOfTextAtSize(learnerLine, 12)) / 2,
            y: height - 270, size: 12, font: helvetica, color: rgb(0.5, 0.5, 0.5),
        });
        const dateLine = `Generated ${new Date(notebook.generated_at).toLocaleDateString('en-IN', {
            day: 'numeric', month: 'long', year: 'numeric',
        })}`;
        cover.drawText(dateLine, {
            x: (width - helvetica.widthOfTextAtSize(dateLine, 11)) / 2,
            y: height - 292, size: 11, font: helvetica, color: rgb(0.6, 0.6, 0.6),
        });
        drawWatermark(cover);

        // Mock test results page, if the learner has completed one
        const mockTest = (notebook as any).mock_test as {
            score_percent: number;
            correct_count: number;
            total_questions: number;
            answers: Array<{ question: string; selected_text: string; is_correct: boolean; correct_option: string | null; chapter_title?: string }>;
            submitted_at: string;
        } | null;

        if (mockTest) {
            let mtPage = doc.addPage(pageSize);
            let mtCursorY = height - margin;
            const maxWidth = width - margin * 2;

            const wrapText = (text: string, font: PDFFont, size: number): string[] => {
                const words = text.replace(/\r/g, '').split(/\s+/);
                const lines: string[] = [];
                let current = '';
                for (const word of words) {
                    const candidate = current ? `${current} ${word}` : word;
                    if (font.widthOfTextAtSize(candidate, size) > maxWidth && current) {
                        lines.push(current);
                        current = word;
                    } else {
                        current = candidate;
                    }
                }
                if (current) lines.push(current);
                return lines;
            };

            const ensureMtSpace = (needed: number) => {
                if (mtCursorY - needed < margin + 20) {
                    drawWatermark(mtPage);
                    mtPage = doc.addPage(pageSize);
                    mtCursorY = height - margin;
                }
            };

            mtPage.drawText('Mock Test Results', { x: margin, y: mtCursorY, size: 18, font: helveticaBold, color: rgb(0.1, 0.1, 0.1) });
            mtCursorY -= 26;
            mtPage.drawText(
                `${mockTest.score_percent}% — ${mockTest.correct_count}/${mockTest.total_questions} correct`,
                { x: margin, y: mtCursorY, size: 12, font: helvetica, color: rgb(0.85, 0.5, 0.1) }
            );
            mtCursorY -= 28;

            (mockTest.answers || []).forEach((qa, i) => {
                const marker = qa.is_correct ? '[correct]' : '[wrong]';
                const markerColor = qa.is_correct ? rgb(0.15, 0.55, 0.3) : rgb(0.75, 0.2, 0.2);
                const qLines = wrapText(`${i + 1}. ${qa.question}`, helveticaBold, 11);
                qLines.forEach((line, li) => {
                    ensureMtSpace(15);
                    mtPage.drawText(line, { x: margin, y: mtCursorY, size: 11, font: helveticaBold, color: rgb(0.15, 0.15, 0.15) });
                    if (li === 0) {
                        const markerWidth = helveticaBold.widthOfTextAtSize(marker, 9);
                        mtPage.drawText(marker, { x: width - margin - markerWidth, y: mtCursorY, size: 9, font: helveticaBold, color: markerColor });
                    }
                    mtCursorY -= 15;
                });
                if (qa.selected_text) {
                    for (const line of wrapText(`Your answer: ${qa.selected_text}`, helvetica, 10)) {
                        ensureMtSpace(14);
                        mtPage.drawText(line, { x: margin + 12, y: mtCursorY, size: 10, font: helvetica, color: markerColor });
                        mtCursorY -= 14;
                    }
                }
                if (!qa.is_correct && qa.correct_option) {
                    for (const line of wrapText(`Correct answer: ${qa.correct_option}`, helvetica, 10)) {
                        ensureMtSpace(14);
                        mtPage.drawText(line, { x: margin + 12, y: mtCursorY, size: 10, font: helvetica, color: rgb(0.15, 0.55, 0.3) });
                        mtCursorY -= 14;
                    }
                }
                mtCursorY -= 8;
            });
            drawWatermark(mtPage);
        }

        // One page per chapter that has any learner content
        const contentEntries = notebook.entries.filter(
            (e) => e.notes || e.task_response || e.quiz_score || (e as any).doc_summary
        );
        const pagesToRender = contentEntries.length ? contentEntries : notebook.entries;

        for (const entry of pagesToRender) {
            let page = doc.addPage(pageSize);
            let cursorY = height - margin;
            const maxWidth = width - margin * 2;

            const wrapText = (text: string, font: PDFFont, size: number): string[] => {
                const words = text.replace(/\r/g, '').split(/\s+/);
                const lines: string[] = [];
                let current = '';
                for (const word of words) {
                    const candidate = current ? `${current} ${word}` : word;
                    if (font.widthOfTextAtSize(candidate, size) > maxWidth && current) {
                        lines.push(current);
                        current = word;
                    } else {
                        current = candidate;
                    }
                }
                if (current) lines.push(current);
                return lines;
            };

            const ensureSpace = (needed: number) => {
                if (cursorY - needed < margin + 20) {
                    drawWatermark(page);
                    page = doc.addPage(pageSize);
                    cursorY = height - margin;
                }
            };

            const heading = `Chapter ${entry.chapter_number}: ${entry.title}`;
            for (const line of wrapText(heading, helveticaBold, 18)) {
                ensureSpace(24);
                page.drawText(line, { x: margin, y: cursorY, size: 18, font: helveticaBold, color: rgb(0.1, 0.1, 0.1) });
                cursorY -= 24;
            }
            cursorY -= 8;

            const docSummary = (entry as any).doc_summary as string | null;
            const docImages = ((entry as any).doc_images || []) as string[];
            if (docSummary) {
                ensureSpace(16);
                page.drawText('Chapter Summary', { x: margin, y: cursorY, size: 12, font: helveticaBold, color: rgb(0.2, 0.2, 0.2) });
                cursorY -= 16;
                for (const line of wrapText(docSummary, helvetica, 10.5)) {
                    ensureSpace(15);
                    page.drawText(line, { x: margin, y: cursorY, size: 10.5, font: helvetica, color: rgb(0.35, 0.35, 0.35) });
                    cursorY -= 15;
                }
                cursorY -= 6;

                for (const imageUrl of docImages) {
                    try {
                        const res = await fetch(imageUrl);
                        if (!res.ok) continue;
                        const bytes = new Uint8Array(await res.arrayBuffer());
                        const contentType = res.headers.get('content-type') || '';
                        const embedded = contentType.includes('png') || /\.png($|\?)/i.test(imageUrl)
                            ? await doc.embedPng(bytes)
                            : await doc.embedJpg(bytes);

                        const maxImgWidth = maxWidth;
                        const scale = Math.min(1, maxImgWidth / embedded.width);
                        const imgW = embedded.width * scale;
                        const imgH = embedded.height * scale;

                        ensureSpace(imgH + 10);
                        page.drawImage(embedded, { x: margin, y: cursorY - imgH, width: imgW, height: imgH });
                        cursorY -= imgH + 10;
                    } catch (imgErr) {
                        logger.warn('Notebook PDF: skipping unembeddable image', { imageUrl });
                    }
                }
                cursorY -= 4;
            }

            if (entry.quiz_score !== null) {
                ensureSpace(18);
                page.drawText(`Quiz score: ${entry.quiz_score}% (${entry.quiz_attempts} attempt${entry.quiz_attempts === 1 ? '' : 's'})`, {
                    x: margin, y: cursorY, size: 11, font: helvetica, color: rgb(0.85, 0.5, 0.1),
                });
                cursorY -= 22;

                const quizAnswers = Array.isArray((entry as any).quiz_answers) ? (entry as any).quiz_answers : [];
                for (const [i, qa] of quizAnswers.entries()) {
                    const isCorrect = Boolean(qa.is_correct);
                    const marker = isCorrect ? '[correct]' : '[wrong]';
                    const markerColor = isCorrect ? rgb(0.15, 0.55, 0.3) : rgb(0.75, 0.2, 0.2);

                    ensureSpace(16);
                    const qLines = wrapText(`${i + 1}. ${qa.question || ''}`, helveticaBold, 11);
                    qLines.forEach((line, li) => {
                        ensureSpace(15);
                        page.drawText(line, { x: margin, y: cursorY, size: 11, font: helveticaBold, color: rgb(0.15, 0.15, 0.15) });
                        if (li === 0) {
                            const markerWidth = helveticaBold.widthOfTextAtSize(marker, 9);
                            page.drawText(marker, { x: width - margin - markerWidth, y: cursorY, size: 9, font: helveticaBold, color: markerColor });
                        }
                        cursorY -= 15;
                    });

                    if (qa.selected_text) {
                        ensureSpace(14);
                        const answerLabel = isCorrect ? 'Your answer (correct):' : 'Your answer:';
                        for (const line of wrapText(`${answerLabel} ${qa.selected_text}`, helvetica, 10)) {
                            ensureSpace(14);
                            page.drawText(line, { x: margin + 12, y: cursorY, size: 10, font: helvetica, color: markerColor });
                            cursorY -= 14;
                        }
                    }
                    if (!isCorrect && qa.correct_option) {
                        for (const line of wrapText(`Correct answer: ${qa.correct_option}`, helvetica, 10)) {
                            ensureSpace(14);
                            page.drawText(line, { x: margin + 12, y: cursorY, size: 10, font: helvetica, color: rgb(0.15, 0.55, 0.3) });
                            cursorY -= 14;
                        }
                    }
                    cursorY -= 6;
                }
                cursorY -= 6;
            }

            if (entry.notes) {
                ensureSpace(18);
                page.drawText('My Notes', { x: margin, y: cursorY, size: 13, font: helveticaBold, color: rgb(0.2, 0.2, 0.2) });
                cursorY -= 18;
                for (const rawLine of entry.notes.split('\n')) {
                    const lines = rawLine.trim() ? wrapText(rawLine, helvetica, 11) : [''];
                    for (const line of lines) {
                        ensureSpace(16);
                        page.drawText(line, { x: margin, y: cursorY, size: 11, font: helvetica, color: rgb(0.25, 0.25, 0.25) });
                        cursorY -= 16;
                    }
                }
                cursorY -= 10;
            }

            if (entry.task_response) {
                ensureSpace(18);
                page.drawText('Task Response', { x: margin, y: cursorY, size: 13, font: helveticaBold, color: rgb(0.2, 0.2, 0.2) });
                cursorY -= 18;
                for (const rawLine of entry.task_response.split('\n')) {
                    const lines = rawLine.trim() ? wrapText(rawLine, helvetica, 11) : [''];
                    for (const line of lines) {
                        ensureSpace(16);
                        page.drawText(line, { x: margin, y: cursorY, size: 11, font: helvetica, color: rgb(0.25, 0.25, 0.25) });
                        cursorY -= 16;
                    }
                }
            }

            if (!entry.notes && !entry.task_response && entry.quiz_score === null && !docSummary) {
                page.drawText('No notes yet — write some from the chapter page!', {
                    x: margin, y: cursorY, size: 11, font: helvetica, color: rgb(0.6, 0.6, 0.6),
                });
            }

            drawWatermark(page);
        }

        return doc.save();
    }
}
