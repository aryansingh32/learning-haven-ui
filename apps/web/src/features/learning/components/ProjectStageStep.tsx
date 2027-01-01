import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, ExternalLink, Loader2 } from 'lucide-react';
import { buildHavenService, type EditorStageRunResult } from '@/features/build-haven/api/build-haven.service';
import {
  ChallengeSplitWorkspace,
  type WorkspaceRunOutput,
} from './ChallengeSplitWorkspace';
import { AuthGateDialog } from './AuthGateDialog';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';

interface ProjectStageStepProps {
  chapterId: string;
  chapterTitle?: string;
  courseId?: string;
  programSlug: string;
  stageNumber: number;
  language?: string;
  isCompleted: boolean;
  autoExpandOnInteract?: boolean;
  safetyDisclaimer?: string | null;
  orbNodes?: import('./ProgressOrbsRail').ProgressOrbNode[];
  onSelectOrb?: (node: import('./ProgressOrbsRail').ProgressOrbNode, index: number) => void;
  stepNav?: {
    prevLabel?: string;
    onPrev?: () => void;
    nextLabel?: string;
    onNext?: () => void;
  };
  onPassed: () => void;
}

/**
 * Connects a course chapter's `project_stage` step directly to Forge's isolated
 * Build Haven editor & Docker verification sandbox so learners add each chapter's
 * idea straight to their own service without leaving Learn.
 */
export function ProjectStageStep({
  chapterId,
  chapterTitle,
  courseId,
  programSlug,
  stageNumber,
  language,
  isCompleted,
  autoExpandOnInteract = true,
  safetyDisclaimer,
  orbNodes,
  onSelectOrb,
  stepNav,
  onPassed,
}: ProjectStageStepProps) {
  const { isAuthenticated } = useAuth();
  const qc = useQueryClient();
  const [authOpen, setAuthOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [running, setRunning] = useState(false);
  const [activeLessonId, setActiveLessonId] = useState('');
  const [lessonRunStates, setLessonRunStates] = useState<Record<string, WorkspaceRunOutput>>({});
  const [passedLessonIds, setPassedLessonIds] = useState<string[]>([]);
  const [runState, setRunState] = useState<WorkspaceRunOutput>({
    status: isCompleted ? 'passed' : 'idle',
    category: isCompleted ? 'passed' : undefined,
    summary: isCompleted ? 'Project stage tests passed on the server.' : undefined,
  });

  const requestedLang = language ? language.toLowerCase() : undefined;
  const wsQuery = useQuery({
    queryKey: ['build-workspace', programSlug, requestedLang || 'default'],
    queryFn: () =>
      buildHavenService.getWorkspace(programSlug, requestedLang ? { language: requestedLang } : undefined),
    enabled: Boolean(programSlug && isAuthenticated),
  });

  const workspace = wsQuery.data?.workspace;
  const challenge = workspace?.challenge;
  const enrollment = workspace?.enrollment;
  const effectiveLang =
    requestedLang ||
    (enrollment as { language?: string } | undefined)?.language ||
    (challenge as { languages?: Array<{ language: string }> } | undefined)?.languages?.[0]?.language ||
    'typescript';
  const stage = (challenge?.stages || []).find((s) => s.stage_number === stageNumber);
  const stageLessons = Array.isArray(stage?.lessons) ? stage.lessons : [];
  const isMultiLesson = stageLessons.length > 0;
  const effectiveLessonId = isMultiLesson
    ? (stageLessons.some((l) => l.id === activeLessonId) ? activeLessonId : stageLessons[0].id)
    : undefined;

  useEffect(() => {
    setActiveLessonId(stageLessons[0]?.id || '');
    setLessonRunStates({});
    setPassedLessonIds(Array.isArray(stage?.passed_lessons) ? stage.passed_lessons : []);
  }, [stage?.id, stage?.passed_lessons, stageLessons.length]);

  // Auto-start editor enrollment seamlessly when authenticated user opens project step
  useEffect(() => {
    if (!isAuthenticated || wsQuery.isLoading || !challenge || enrollment || starting) return;
    setStarting(true);
    buildHavenService
      .startChallenge(programSlug, effectiveLang, 'editor')
      .then(() => qc.invalidateQueries({ queryKey: ['build-workspace', programSlug] }))
      .catch(() => {})
      .finally(() => setStarting(false));
  }, [isAuthenticated, wsQuery.isLoading, challenge, enrollment, starting, programSlug, effectiveLang, qc]);

  if (!isAuthenticated) {
    return (
      <div className="space-y-4 rounded-xl border border-border bg-secondary/40 p-5">
        <h3 className="font-display text-lg font-bold text-foreground">
          Apply this chapter to your route project
        </h3>
        <p className="text-sm text-muted-foreground">
          Project Stage {stageNumber} runs inside an isolated container sandbox. Sign in to edit and run stage integration tests on the server.
        </p>
        <button
          type="button"
          onClick={() => setAuthOpen(true)}
          className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground"
        >
          Sign in to open project IDE
        </button>
        <AuthGateDialog open={authOpen} onClose={() => setAuthOpen(false)} draftSavedLocally={false} />
      </div>
    );
  }

  if (wsQuery.isLoading || starting || !stage || !enrollment) {
    return (
      <div className="flex min-h-[240px] items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
        Preparing your project sandbox…
      </div>
    );
  }

  const execute = async (files: Record<string, string>, mode: 'run' | 'submit', lessonIdArg?: string) => {
    setRunning(true);
    const targetLessonId = lessonIdArg || effectiveLessonId;
    if (isMultiLesson && targetLessonId) {
      setLessonRunStates((prev) => ({ ...prev, [targetLessonId]: { status: 'running' } }));
    } else {
      setRunState({ status: 'running' });
    }
    try {
      const res: EditorStageRunResult = await buildHavenService.submitEditorStage(
        enrollment.id,
        stage.id,
        files,
        mode,
        isMultiLesson ? targetLessonId : undefined
      );
      const nextOut: WorkspaceRunOutput = {
        status: res.status,
        category: res.status === 'passed' ? 'passed' : res.failure_category || 'test_failed',
        summary: res.feedback?.summary || (res.status === 'passed' ? 'All stage checks passed.' : 'Tests failed.'),
        checks: res.feedback?.checks,
        metrics: res.metrics,
        logs: res.output,
      };
      if (isMultiLesson && targetLessonId) {
        setLessonRunStates((prev) => ({ ...prev, [targetLessonId]: nextOut }));
        if (Array.isArray(res.passed_lessons)) {
          setPassedLessonIds(res.passed_lessons);
        } else if (res.status === 'passed' && mode === 'submit') {
          setPassedLessonIds((prev) => (prev.includes(targetLessonId) ? prev : [...prev, targetLessonId]));
        }
      } else {
        setRunState(nextOut);
      }

      if (res.status === 'passed' && mode === 'submit') {
        const allDone = !isMultiLesson || res.all_lessons_passed !== false;
        toast.success(allDone ? `Project Stage ${stageNumber} verified!` : 'Chapter step passed!');
        void qc.invalidateQueries({ queryKey: ['build-workspace', programSlug] });
        void qc.invalidateQueries({ queryKey: ['chapter', chapterId] });
        if (allDone) {
          onPassed();
        } else if (targetLessonId) {
          const curIdx = stageLessons.findIndex((l) => l.id === targetLessonId);
          const nextLesson = stageLessons[curIdx + 1];
          if (nextLesson) {
            setTimeout(() => setActiveLessonId(nextLesson.id), 750);
          }
        }
      } else if (res.status === 'failed') {
        toast.error('Stage tests did not pass yet — inspect Sent / Expected / Actual below.');
      }
    } catch (err: any) {
      const errOut: WorkspaceRunOutput = {
        status: 'failed',
        category: 'platform_error',
        summary: err?.message || 'Verification error',
      };
      if (isMultiLesson && targetLessonId) {
        setLessonRunStates((prev) => ({ ...prev, [targetLessonId]: errOut }));
      } else {
        setRunState(errOut);
      }
      toast.error(err?.message || 'Could not execute stage verification');
    } finally {
      setRunning(false);
    }
  };

  const activeRunState = isMultiLesson && effectiveLessonId
    ? lessonRunStates[effectiveLessonId] ||
      (passedLessonIds.includes(effectiveLessonId)
        ? ({ status: 'passed', category: 'passed', summary: 'Previously verified on server.' } as WorkspaceRunOutput)
        : ({ status: 'idle' } as WorkspaceRunOutput))
    : runState;

  return (
    <div className="space-y-4">
      {isCompleted && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success/40 bg-success/10 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-success-text">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            Stage {stageNumber} verified &amp; saved on the server.
          </div>
          <div className="flex items-center gap-2">
            <Link
              to={`/projects/${programSlug}/workspace?stage=${stageNumber}`}
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
            >
              Open full Build IDE <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={onPassed}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-ink-foreground"
            >
              Continue <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <ChallengeSplitWorkspace
        draftStorageKey={`forge_project_draft_${programSlug}_${stage.stage_number}`}
        stageScopeId={stage.id}
        title={stage.title}
        subtitle={`${challenge.title} · Stage ${stage.stage_number}${challenge.stages?.length ? ` of ${challenge.stages.length}` : ''}`}
        chapterId={chapterId}
        chapterTitle={chapterTitle}
        courseId={courseId}
        language={effectiveLang}
        lessons={stageLessons}
        activeLessonId={effectiveLessonId}
        onSelectLesson={(nextId) => setActiveLessonId(nextId)}
        passedLessonIds={passedLessonIds}
        workspaceConfig={
          stage.workspace_config ||
          (isMultiLesson ? { unit_label: 'Chapter' } : undefined)
        }
        docBlocks={stage.doc_blocks}
        shortDocsMd={stage.short_docs_md}
        tutorialMd={stage.tutorial_md}
        visualizer={stage.visualizer}
        orbNodes={orbNodes}
        onSelectOrb={onSelectOrb}
        stepNav={stepNav}
        autoExpandOnInteract={autoExpandOnInteract}
        safetyDisclaimer={safetyDisclaimer}
        starterFiles={stage.starter_files || {}}
        initialDraftFiles={enrollment.editor_draft || undefined}
        solutionFiles={stage.solution_files || null}
        hasSolution={Boolean(stage.solution_available || stage.has_solution)}
        onRevealSolution={
          stage.solution_available || stage.workspace_config?.allow_solution_reveal
            ? async (lessonIdArg) => {
                const res = await buildHavenService.unlockStageSolution(enrollment.id, stage.id, lessonIdArg);
                return res?.solution_files || null;
              }
            : undefined
        }
        instructionsMd={stage.instructions || stage.description || ''}
        contractMd={stage.contract_markdown || challenge.product_contract}
        hints={stage.hints || []}
        isRunning={running}
        runState={activeRunState}
        onSaveDraft={(files, lessonIdArg) =>
          buildHavenService.saveEditorDraft(enrollment.id, files, lessonIdArg, stage.id)
        }
        onRun={(files, lessonIdArg) => execute(files, 'run', lessonIdArg)}
        onSubmit={(files, lessonIdArg) => execute(files, 'submit', lessonIdArg)}
      />
    </div>
  );
}
