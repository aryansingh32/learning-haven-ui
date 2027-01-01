import { pool } from '../../../config/database';
import { CourseAccessService } from './courseAccess.service';

function sanitizeBreakConfigPublic(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const cfg = raw as Record<string, unknown>;
  if (!Array.isArray(cfg.explainQuestions)) return { ...cfg };
  return {
    ...cfg,
    explainQuestions: cfg.explainQuestions.map((q: any) => {
      if (!q || typeof q !== 'object') return q;
      const { correctIndex: _c1, correct_index: _c2, explanation: _e, ...safe } = q;
      return safe;
    }),
  };
}

function normalizeUiConfig(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as Record<string, unknown>;
}

export class RoutesService {
  static async listRoutes() {
    const { rows } = await pool.query(
      `SELECT r.id,
              r.slug,
              r.title,
              r.subtitle,
              r.subtitle AS tagline,
              r.description,
              r.status,
              r.project_program_id,
              r.project_program_id AS default_project_id,
              r.free_chapters_count,
              r.free_break_rounds,
              r.estimated_hours,
              r.order_index,
              r.order_index AS sort_order,
              r.badge_label,
              r.overview_heading,
              r.overview_summary,
              r.projects_heading,
              r.projects_summary,
              r.primary_cta_label,
              r.continue_cta_label,
              r.projects_cta_label,
              r.safety_disclaimer,
              r.ui_config,
              r.metadata,
              ap.slug AS project_slug,
              ap.title AS project_title,
              ap.short_tagline AS project_tagline,
              ap.total_projects AS project_stage_count,
              GREATEST(
                (SELECT COUNT(*)::int FROM public.learning_route_projects lrp WHERE lrp.route_id = r.id),
                CASE WHEN r.project_program_id IS NOT NULL THEN 1 ELSE 0 END
              ) AS project_count,
              (
                SELECT COUNT(*)::int
                FROM public.courses c
                WHERE c.route_id = r.id AND c.is_published = true AND c.deleted_at IS NULL
              ) AS course_count,
              (
                SELECT COUNT(*)::int
                FROM public.chapters ch
                JOIN public.courses c ON c.id = ch.course_id
                WHERE c.route_id = r.id AND c.is_published = true AND c.deleted_at IS NULL
              ) AS chapter_count
       FROM public.learning_routes r
       LEFT JOIN public.apprenticeship_programs ap ON ap.id = r.project_program_id
       ORDER BY r.order_index ASC, r.created_at ASC`
    );
    return rows.map((r: any) => ({ ...r, ui_config: normalizeUiConfig(r.ui_config) }));
  }

  static async getRouteBySlug(slug: string, userId?: string | null) {
    const { rows: routeRows } = await pool.query(
      `SELECT r.id,
              r.slug,
              r.title,
              r.subtitle,
              r.subtitle AS tagline,
              r.description,
              r.status,
              r.project_program_id,
              r.project_program_id AS default_project_id,
              r.free_chapters_count,
              r.free_break_rounds,
              r.estimated_hours,
              r.order_index,
              r.order_index AS sort_order,
              r.badge_label,
              r.overview_heading,
              r.overview_summary,
              r.projects_heading,
              r.projects_summary,
              r.primary_cta_label,
              r.continue_cta_label,
              r.projects_cta_label,
              r.safety_disclaimer,
              r.ui_config,
              r.metadata,
              ap.slug AS project_slug,
              ap.title AS project_title,
              ap.description AS project_description,
              ap.short_tagline AS project_tagline,
              ap.product_contract AS project_contract,
              ap.available_modes AS project_available_modes,
              ap.default_mode AS project_default_mode
       FROM public.learning_routes r
       LEFT JOIN public.apprenticeship_programs ap ON ap.id = r.project_program_id
       WHERE r.slug = $1`,
      [slug]
    );
    const rawRoute = routeRows[0];
    if (!rawRoute) return null;
    const route = { ...rawRoute, ui_config: normalizeUiConfig(rawRoute.ui_config) };

    const projectProgramId: string | null = route.project_program_id ?? route.default_project_id ?? null;

    // Fetch all ordered projects linked to this route (multi-project support)
    const linkedProjRes = await pool
      .query(
        `SELECT lrp.program_id AS id,
                lrp.order_index,
                lrp.is_primary,
                lrp.recommended_after_course_order,
                lrp.custom_summary,
                ap.slug,
                ap.title,
                ap.description,
                ap.short_tagline,
                ap.difficulty_level,
                ap.product_contract,
                ap.available_modes,
                ap.default_mode
         FROM public.learning_route_projects lrp
         JOIN public.apprenticeship_programs ap ON ap.id = lrp.program_id
         WHERE lrp.route_id = $1
         ORDER BY lrp.order_index ASC, ap.created_at ASC`,
        [route.id]
      )
      .catch(() => ({ rows: [] as any[] }));

    let baseProjects: any[] = linkedProjRes.rows || [];
    if (baseProjects.length === 0 && projectProgramId) {
      baseProjects = [
        {
          id: projectProgramId,
          order_index: 1,
          is_primary: true,
          recommended_after_course_order: 1,
          custom_summary: null,
          slug: route.project_slug,
          title: route.project_title,
          description: route.project_description,
          short_tagline: route.project_tagline,
          difficulty_level: null,
          product_contract: route.project_contract,
          available_modes: route.project_available_modes || ['editor', 'traditional'],
          default_mode: route.project_default_mode || 'editor',
        },
      ];
    }
    const projectIds: string[] = baseProjects.map((p: any) => p.id).filter(Boolean);

    const { rows: courses } = await pool.query(
      `SELECT id, title, slug, description, difficulty_level, is_premium, track_order, cover_image AS thumbnail_url, duration_days
       FROM public.courses
       WHERE route_id = $1 AND is_published = true AND deleted_at IS NULL
       ORDER BY track_order ASC NULLS LAST, order_index ASC, created_at ASC`,
      [route.id]
    );

    const courseIds = courses.map((c: any) => c.id);
    const chaptersByCourse = new Map<string, any[]>();
    const chapterIds: string[] = [];

    if (courseIds.length > 0) {
      const { rows: chapters } = await pool.query(
        `SELECT ch.id, ch.course_id, ch.chapter_number, ch.title, ch.topic_tag, ch.difficulty,
                ch.story_hook, ch.est_minutes, ch.content_version, ch.project_stage_id
         FROM public.chapters ch
         WHERE ch.course_id = ANY($1::uuid[]) AND COALESCE(ch.is_active, true) = true
         ORDER BY ch.chapter_number ASC`,
        [courseIds]
      );

      const chIds = chapters.map((ch: any) => ch.id);
      const stepsByChapter = new Map<string, any[]>();
      if (chIds.length > 0) {
        const { rows: steps } = await pool.query(
          `SELECT id, chapter_id, step_number, type, title, step_version
           FROM public.steps
           WHERE chapter_id = ANY($1::uuid[])
           ORDER BY step_number ASC`,
          [chIds]
        );
        for (const s of steps) {
          const list = stepsByChapter.get(s.chapter_id) || [];
          list.push(s);
          stepsByChapter.set(s.chapter_id, list);
        }
      }

      for (const ch of chapters) {
        chapterIds.push(ch.id);
        const list = chaptersByCourse.get(ch.course_id) || [];
        list.push({
          ...ch,
          steps: stepsByChapter.get(ch.id) || [],
        });
        chaptersByCourse.set(ch.course_id, list);
      }
    }

    const stagesByProgram = new Map<string, any[]>();
    if (projectIds.length > 0) {
      const { rows: stageRows } = await pool.query(
        `SELECT id, program_id, stage_number, short_id, title, difficulty, description,
                stage_kind, access_tier, stage_version, break_config
         FROM public.build_stages
         WHERE program_id = ANY($1::uuid[]) AND is_active = true
         ORDER BY sort_order ASC, stage_number ASC`,
        [projectIds]
      );
      for (const s of stageRows) {
        const pid = s.program_id || projectIds[0];
        const list = stagesByProgram.get(pid) || [];
        list.push({
          ...s,
          break_config: sanitizeBreakConfigPublic(s.break_config),
        });
        stagesByProgram.set(pid, list);
      }
    }

    let progressByChapter = new Map<string, any>();
    const enrollmentByProgram = new Map<string, any>();
    let hasPaidPlan = false;

    if (userId) {
      hasPaidPlan = await CourseAccessService.hasPaidPlan(userId);
      if (chapterIds.length > 0) {
        const { rows: progRows } = await pool.query(
          `SELECT chapter_id, status, steps_completed, quiz_score, tasks_completed, challenge_passed, challenge_attempts, content_version
           FROM public.user_chapter_progress
           WHERE user_id = $1 AND chapter_id = ANY($2::uuid[])`,
          [userId, chapterIds]
        );
        for (const p of progRows) {
          progressByChapter.set(p.chapter_id, p);
        }
      }

      if (projectIds.length > 0) {
        const { rows: enrollRows } = await pool.query(
          `SELECT DISTINCT ON (program_id)
                  id, program_id, language, build_mode, project_state, version_1_at, fixed_at,
                  current_stage, completed_stages, total_stages, progress_percentage, status
           FROM public.build_enrollments
           WHERE user_id = $1 AND program_id = ANY($2::uuid[]) AND deleted_at IS NULL
           ORDER BY program_id, updated_at DESC`,
          [userId, projectIds]
        );
        for (const e of enrollRows) {
          enrollmentByProgram.set(e.program_id || projectIds[0], e);
        }
      }
    }

    const enrichedCourses = courses.map((course: any) => {
      const chList = (chaptersByCourse.get(course.id) || []).map((ch: any) => {
        const prog = progressByChapter.get(ch.id) || null;
        const isFree = Number(ch.chapter_number) === 1 || !course.is_premium || hasPaidPlan;
        return {
          ...ch,
          access_tier: course.is_premium && Number(ch.chapter_number) > 1 ? 'paid' : 'free',
          locked_by_plan: !isFree,
          progress: prog,
        };
      });
      return {
        ...course,
        chapters: chList,
      };
    });

    const enrichedProjects = baseProjects.map((proj: any) => {
      const enrollment = enrollmentByProgram.get(proj.id) || null;
      const completedStageNums = new Set<number>(
        Array.isArray(enrollment?.completed_stages) ? enrollment.completed_stages : []
      );
      const rawStages = stagesByProgram.get(proj.id) || [];
      const stages = rawStages.map((st: any) => ({
        ...st,
        passed: completedStageNums.has(Number(st.stage_number)),
        locked_by_plan: st.access_tier === 'paid' && !hasPaidPlan,
      }));
      return {
        id: proj.id,
        slug: proj.slug,
        title: proj.title,
        description: proj.custom_summary || proj.description,
        short_tagline: proj.short_tagline,
        difficulty_level: proj.difficulty_level,
        product_contract: proj.product_contract,
        available_modes: proj.available_modes || ['editor', 'traditional'],
        default_mode: proj.default_mode || 'editor',
        order_index: proj.order_index ?? 1,
        is_primary: Boolean(proj.is_primary),
        recommended_after_course_order: proj.recommended_after_course_order ?? null,
        stages,
        enrollment,
      };
    });

    const primaryProject = enrichedProjects.find((p) => p.is_primary) || enrichedProjects[0] || null;

    // Fetch admin-configured route banners & interactive stepping/roadmap nodes
    const [bannersRes, nodesRes] = await Promise.all([
      pool
        .query(
          `SELECT id, route_id, title, body, badge_label, tone, placement,
                  cta_label, cta_action_type, cta_target, order_index, is_active
           FROM public.learning_route_banners
           WHERE route_id = $1 AND is_active = true
           ORDER BY order_index ASC, created_at ASC`,
          [route.id]
        )
        .catch(() => ({ rows: [] as any[] })),
      pool
        .query(
          `SELECT n.id,
                  n.route_id,
                  n.parent_node_id,
                  n.unit_label,
                  n.node_kind,
                  n.title,
                  n.subtitle,
                  n.description_md,
                  n.icon_name,
                  n.accent_tone,
                  n.layout_lane,
                  n.order_index,
                  n.linked_course_id,
                  n.linked_chapter_id,
                  n.linked_program_id,
                  n.linked_stage_number,
                  n.custom_url,
                  n.click_behavior,
                  n.resources_json,
                  n.metadata_json,
                  n.is_published,
                  c.slug AS linked_course_slug,
                  c.title AS linked_course_title,
                  ch.chapter_number AS linked_chapter_number,
                  ch.title AS linked_chapter_title,
                  ap.slug AS linked_project_slug,
                  ap.title AS linked_project_title
           FROM public.learning_route_nodes n
           LEFT JOIN public.courses c ON c.id = n.linked_course_id
           LEFT JOIN public.chapters ch ON ch.id = n.linked_chapter_id
           LEFT JOIN public.apprenticeship_programs ap ON ap.id = n.linked_program_id
           WHERE n.route_id = $1 AND n.is_published = true
           ORDER BY n.order_index ASC, n.created_at ASC`,
          [route.id]
        )
        .catch(() => ({ rows: [] as any[] })),
    ]);

    const nodeProgressMap = new Map<string, string>();
    const rawNodes = nodesRes.rows || [];
    if (userId && rawNodes.length > 0) {
      const { rows: npRows } = await pool
        .query(
          `SELECT node_id, status FROM public.user_route_node_progress
           WHERE user_id = $1 AND node_id = ANY($2::uuid[])`,
          [userId, rawNodes.map((n: any) => n.id)]
        )
        .catch(() => ({ rows: [] as any[] }));
      for (const np of npRows) {
        nodeProgressMap.set(np.node_id, np.status);
      }
    }

    const stagePassedLookup = new Map<string, boolean>();
    for (const p of enrichedProjects) {
      for (const st of p.stages || []) {
        stagePassedLookup.set(`${p.id}:${st.stage_number}`, Boolean(st.passed));
      }
    }

    const nodes = rawNodes.map((n: any) => {
      const chProg = n.linked_chapter_id ? progressByChapter.get(n.linked_chapter_id) : null;
      const stagePassed =
        n.linked_program_id && n.linked_stage_number
          ? Boolean(stagePassedLookup.get(`${n.linked_program_id}:${n.linked_stage_number}`))
          : false;
      const explicitStatus = nodeProgressMap.get(n.id) || null;
      const derivedStatus: 'todo' | 'in_progress' | 'completed' =
        explicitStatus === 'completed' || explicitStatus === 'in_progress' || explicitStatus === 'todo'
          ? explicitStatus
          : chProg?.status === 'COMPLETED' || stagePassed
          ? 'completed'
          : chProg?.status === 'IN_PROGRESS'
          ? 'in_progress'
          : 'todo';
      return {
        ...n,
        resources_json: Array.isArray(n.resources_json) ? n.resources_json : [],
        metadata_json: n.metadata_json && typeof n.metadata_json === 'object' ? n.metadata_json : {},
        user_status: derivedStatus,
      };
    });

    return {
      route,
      courses: enrichedCourses,
      projects: enrichedProjects,
      project: primaryProject,
      banners: bannersRes.rows || [],
      nodes,
      has_paid_plan: hasPaidPlan,
    };
  }

  static async setUserNodeStatus(
    userId: string,
    nodeId: string,
    status: 'todo' | 'in_progress' | 'completed'
  ) {
    const clean = status === 'completed' || status === 'in_progress' ? status : 'todo';
    const { rows } = await pool.query(
      `INSERT INTO public.user_route_node_progress (user_id, node_id, status, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (user_id, node_id) DO UPDATE SET
         status = EXCLUDED.status,
         updated_at = now()
       RETURNING node_id, status, updated_at`,
      [userId, nodeId, clean]
    );
    return rows[0];
  }

  static async listSpellbook(userId?: string | null, q?: string) {
    const search = typeof q === 'string' && q.trim() ? `%${q.trim()}%` : null;
    const { rows: cards } = await pool.query(
      `SELECT sc.slug,
              sc.slug AS id,
              sc.course_id,
              sc.chapter_number,
              sc.title,
              sc.category,
              sc.category AS topic_tag,
              COALESCE(r.slug, 'backend') AS route_slug,
              sc.summary_md,
              sc.code_snippet,
              sc.language,
              sc.order_index,
              sc.order_index AS sort_order
       FROM public.spellbook_cards sc
       LEFT JOIN public.courses c ON c.id = sc.course_id
       LEFT JOIN public.learning_routes r ON r.id = c.route_id
       ${search ? 'WHERE sc.title ILIKE $1 OR sc.category ILIKE $1 OR sc.summary_md ILIKE $1' : ''}
       ORDER BY sc.order_index ASC, sc.title ASC`,
      search ? [search] : []
    );

    const unlockedSet = new Set<string>();
    if (userId) {
      const { rows: unlockedRows } = await pool.query(
        `SELECT card_slug FROM public.user_spellbook_unlocks WHERE user_id = $1`,
        [userId]
      );
      for (const r of unlockedRows) {
        unlockedSet.add(r.card_slug ?? r.card_id);
      }
    }

    return cards.map((card: any) => {
      const key = card.slug ?? card.id;
      const unlocked = unlockedSet.has(key);
      return {
        id: card.id ?? card.slug,
        slug: card.slug,
        title: card.title,
        topic_tag: card.topic_tag ?? card.category ?? 'general',
        category: card.category ?? card.topic_tag ?? 'general',
        route_slug: card.route_slug ?? 'backend',
        course_id: card.course_id ?? null,
        chapter_number: card.chapter_number ?? null,
        unlocked,
        summary_md: unlocked ? card.summary_md : 'Complete the matching chapter challenge to unlock this reference note.',
        code_snippet: unlocked ? card.code_snippet : null,
      };
    });
  }

  static async unlockSpellbookCardsForChapter(userId: string, chapterId: string) {
    await pool
      .query(
        `INSERT INTO public.user_spellbook_unlocks (user_id, card_slug)
         SELECT $1, sc.slug
         FROM public.spellbook_cards sc
         JOIN public.chapters ch ON ch.course_id = sc.course_id AND ch.chapter_number = sc.chapter_number
         WHERE ch.id = $2
         ON CONFLICT (user_id, card_slug) DO NOTHING`,
        [userId, chapterId]
      )
      .catch(() => {});
  }

  /**
   * Returns whether unified Forge Folio (Pattern Cards + Notes) is currently
   * 'free' for all learners (default) or 'premium' (admin-configured Pro gate).
   */
  static async getFolioAccessMode(): Promise<'free' | 'premium'> {
    try {
      const { rows } = await pool.query(
        `SELECT value FROM public.system_settings WHERE key IN ('folio_access_mode', 'fieldbook_access_mode') ORDER BY updated_at DESC NULLS LAST LIMIT 1`
      );
      const raw = rows[0]?.value;
      if (typeof raw === 'string') {
        const cleaned = raw.replace(/^"+|"+$/g, '').trim().toLowerCase();
        if (cleaned === 'premium') return 'premium';
      }
    } catch {
      // Default open if table/row not provisioned yet
    }
    return 'free';
  }

  static async setFolioAccessMode(
    mode: 'free' | 'premium',
    adminId?: string | null
  ): Promise<{ mode: 'free' | 'premium' }> {
    const normalized: 'free' | 'premium' = mode === 'premium' ? 'premium' : 'free';
    await pool.query(
      `INSERT INTO public.system_settings (key, value, category, description, updated_by, updated_at)
       VALUES ('folio_access_mode', $1, 'learning', 'Controls whether Forge Folio (pattern cards + chapter notes) is free for everyone or restricted to paid plans', $2, now())
       ON CONFLICT (key) DO UPDATE SET
         value = EXCLUDED.value,
         updated_by = COALESCE(EXCLUDED.updated_by, public.system_settings.updated_by),
         updated_at = now()`,
      [JSON.stringify(normalized), adminId || null]
    );
    return { mode: normalized };
  }

  static async checkFolioAccess(userId?: string | null): Promise<{
    mode: 'free' | 'premium';
    allowed: boolean;
    upgrade_required: boolean;
    has_paid_plan: boolean;
  }> {
    const mode = await RoutesService.getFolioAccessMode();
    if (mode === 'free') {
      const hasPaid = userId ? await CourseAccessService.hasPaidPlan(userId) : false;
      return { mode, allowed: true, upgrade_required: false, has_paid_plan: hasPaid };
    }
    if (!userId) {
      return { mode, allowed: false, upgrade_required: true, has_paid_plan: false };
    }
    const [hasPaid, roleRes] = await Promise.all([
      CourseAccessService.hasPaidPlan(userId),
      pool.query(`SELECT role FROM public.users WHERE id = $1 LIMIT 1`, [userId]).catch(() => ({ rows: [] as any[] })),
    ]);
    const role = String(roleRes.rows[0]?.role || '').toLowerCase();
    const isAdmin = role === 'admin' || role === 'super_admin';
    const allowed = Boolean(hasPaid || isAdmin);
    return { mode, allowed, upgrade_required: !allowed, has_paid_plan: hasPaid };
  }

  static async getFolioPayload(userId?: string | null, q?: string) {
    const [access, rawCards] = await Promise.all([
      RoutesService.checkFolioAccess(userId),
      RoutesService.listSpellbook(userId, q),
    ]);

    const cards =
      access.mode === 'premium' && !access.allowed
        ? rawCards.map((c: any) => ({
            ...c,
            unlocked: false,
            locked_by_plan: true,
            summary_md: 'Upgrade to Pro to unlock Forge Folio pattern cards and personal notes.',
            code_snippet: null,
          }))
        : rawCards.map((c: any) => ({ ...c, locked_by_plan: false }));

    let courses: any[] = [];
    if (userId && access.allowed) {
      const { rows } = await pool.query(
        `SELECT c.id,
                c.title,
                c.slug,
                COUNT(DISTINCT ch.id)::int AS total_chapters,
                COUNT(DISTINCT cn.chapter_id)::int AS notes_count,
                COUNT(DISTINCT CASE WHEN ucp.status = 'COMPLETED' THEN ch.id END)::int AS completed_chapters
         FROM public.courses c
         JOIN public.chapters ch ON ch.course_id = c.id AND COALESCE(ch.is_active, true) = true
         LEFT JOIN public.chapter_notes cn ON cn.chapter_id = ch.id AND cn.user_id = $1 AND length(trim(cn.content)) > 0
         LEFT JOIN public.user_chapter_progress ucp ON ucp.chapter_id = ch.id AND ucp.user_id = $1
         WHERE c.is_published = true AND c.deleted_at IS NULL AND COALESCE(c.visibility, 'public') = 'public'
         GROUP BY c.id, c.title, c.slug, c.order_index
         ORDER BY c.order_index ASC NULLS LAST, c.title ASC`,
        [userId]
      ).catch(() => ({ rows: [] as any[] }));
      courses = rows;
    }

    return { cards, access, courses };
  }

  static async adminListRoutes() {
    const { rows } = await pool.query(
      `SELECT r.id,
              r.slug,
              r.title,
              r.subtitle,
              r.subtitle AS tagline,
              r.description,
              r.status,
              r.project_program_id,
              r.project_program_id AS default_project_id,
              r.estimated_hours,
              r.order_index,
              r.order_index AS sort_order,
              r.badge_label,
              r.overview_heading,
              r.overview_summary,
              r.projects_heading,
              r.projects_summary,
              r.primary_cta_label,
              r.continue_cta_label,
              r.projects_cta_label,
              r.safety_disclaimer,
              r.ui_config,
              ap.slug AS project_slug,
              ap.title AS project_title,
              COALESCE(
                (
                  SELECT json_agg(
                    json_build_object(
                      'program_id', lrp.program_id,
                      'order_index', lrp.order_index,
                      'is_primary', lrp.is_primary,
                      'recommended_after_course_order', lrp.recommended_after_course_order,
                      'custom_summary', lrp.custom_summary,
                      'slug', p2.slug,
                      'title', p2.title
                    )
                    ORDER BY lrp.order_index ASC, p2.title ASC
                  )
                  FROM public.learning_route_projects lrp
                  JOIN public.apprenticeship_programs p2 ON p2.id = lrp.program_id
                  WHERE lrp.route_id = r.id
                ),
                '[]'::json
              ) AS projects
       FROM public.learning_routes r
       LEFT JOIN public.apprenticeship_programs ap ON ap.id = r.project_program_id
       ORDER BY r.order_index ASC, r.created_at ASC`
    );
    return rows.map((r: any) => ({ ...r, ui_config: normalizeUiConfig(r.ui_config) }));
  }

  static async adminListRouteProjects(routeId: string) {
    const { rows } = await pool.query(
      `SELECT lrp.route_id,
              lrp.program_id,
              lrp.order_index,
              lrp.is_primary,
              lrp.recommended_after_course_order,
              lrp.custom_summary,
              ap.slug,
              ap.title
       FROM public.learning_route_projects lrp
       JOIN public.apprenticeship_programs ap ON ap.id = lrp.program_id
       WHERE lrp.route_id = $1
       ORDER BY lrp.order_index ASC, ap.created_at ASC`,
      [routeId]
    );
    return rows;
  }

  static async adminSetRouteProjects(
    routeId: string,
    projects: Array<{
      program_id: string;
      order_index?: number;
      is_primary?: boolean;
      recommended_after_course_order?: number | null;
      custom_summary?: string | null;
    }>
  ) {
    const clean = (projects || []).filter((p) => p && typeof p.program_id === 'string' && p.program_id.trim());
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`DELETE FROM public.learning_route_projects WHERE route_id = $1`, [routeId]);
      let primaryId: string | null = null;
      for (let i = 0; i < clean.length; i += 1) {
        const p = clean[i];
        const pid = p.program_id.trim();
        const isPrimary = Boolean(p.is_primary) || (!clean.some((x) => x.is_primary) && i === 0);
        if (isPrimary) primaryId = pid;
        await client.query(
          `INSERT INTO public.learning_route_projects
             (route_id, program_id, order_index, is_primary, recommended_after_course_order, custom_summary)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (route_id, program_id) DO UPDATE SET
             order_index = EXCLUDED.order_index,
             is_primary = EXCLUDED.is_primary,
             recommended_after_course_order = EXCLUDED.recommended_after_course_order,
             custom_summary = EXCLUDED.custom_summary`,
          [
            routeId,
            pid,
            p.order_index ?? i + 1,
            isPrimary,
            p.recommended_after_course_order ?? null,
            p.custom_summary ?? null,
          ]
        );
      }
      await client.query(
        `UPDATE public.learning_routes SET project_program_id = $2, updated_at = now() WHERE id = $1`,
        [routeId, primaryId]
      );
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
    return RoutesService.adminListRouteProjects(routeId);
  }

  static async adminCreateRoute(data: {
    slug: string;
    title: string;
    subtitle?: string;
    tagline?: string;
    description?: string;
    status?: 'active' | 'coming_soon';
    order_index?: number;
    sort_order?: number;
    project_program_id?: string | null;
    default_project_id?: string | null;
    estimated_hours?: number | null;
    badge_label?: string | null;
    overview_heading?: string | null;
    overview_summary?: string | null;
    projects_heading?: string | null;
    projects_summary?: string | null;
    primary_cta_label?: string | null;
    continue_cta_label?: string | null;
    projects_cta_label?: string | null;
    safety_disclaimer?: string | null;
    ui_config?: Record<string, unknown> | null;
    projects?: Array<{
      program_id: string;
      order_index?: number;
      is_primary?: boolean;
      recommended_after_course_order?: number | null;
      custom_summary?: string | null;
    }>;
  }) {
    const subtitle = data.subtitle ?? data.tagline ?? null;
    const orderIndex = data.order_index ?? data.sort_order ?? 10;
    const projectProgramId = (data.project_program_id ?? data.default_project_id) || null;
    const status = data.status === 'active' ? 'active' : 'coming_soon';

    const { rows } = await pool.query(
      `INSERT INTO public.learning_routes
         (slug, title, subtitle, description, status, order_index, project_program_id, estimated_hours,
          badge_label, overview_heading, overview_summary, projects_heading, projects_summary,
          primary_cta_label, continue_cta_label, projects_cta_label, safety_disclaimer, ui_config)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18::jsonb)
       RETURNING *, subtitle AS tagline, order_index AS sort_order, project_program_id AS default_project_id`,
      [
        data.slug.trim().toLowerCase(),
        data.title.trim(),
        subtitle,
        data.description || null,
        status,
        orderIndex,
        projectProgramId,
        data.estimated_hours ?? 12,
        data.badge_label ?? null,
        data.overview_heading ?? null,
        data.overview_summary ?? null,
        data.projects_heading ?? null,
        data.projects_summary ?? null,
        data.primary_cta_label ?? null,
        data.continue_cta_label ?? null,
        data.projects_cta_label ?? null,
        data.safety_disclaimer ?? null,
        JSON.stringify(normalizeUiConfig(data.ui_config)),
      ]
    );
    const created = rows[0];
    if (created && Array.isArray(data.projects)) {
      await RoutesService.adminSetRouteProjects(created.id, data.projects);
    } else if (created && projectProgramId) {
      await RoutesService.adminSetRouteProjects(created.id, [{ program_id: projectProgramId, order_index: 1, is_primary: true }]).catch(() => {});
    }
    return created;
  }

  static async adminUpdateRoute(id: string, data: Record<string, unknown>) {
    const normalized: Record<string, unknown> = {};
    if ('slug' in data) normalized.slug = String(data.slug || '').trim().toLowerCase();
    if ('title' in data) normalized.title = String(data.title || '').trim();
    if ('subtitle' in data || 'tagline' in data) normalized.subtitle = (data.subtitle ?? data.tagline) || null;
    if ('description' in data) normalized.description = data.description || null;
    if ('status' in data) normalized.status = data.status === 'active' ? 'active' : 'coming_soon';
    if ('order_index' in data || 'sort_order' in data) {
      normalized.order_index = Number(data.order_index ?? data.sort_order ?? 0);
    }
    if ('project_program_id' in data || 'default_project_id' in data) {
      const rawProj = data.project_program_id ?? data.default_project_id;
      normalized.project_program_id = rawProj ? String(rawProj) : null;
    }
    if ('estimated_hours' in data) {
      normalized.estimated_hours = data.estimated_hours === '' || data.estimated_hours == null ? 12 : Number(data.estimated_hours);
    }
    for (const col of [
      'badge_label',
      'overview_heading',
      'overview_summary',
      'projects_heading',
      'projects_summary',
      'primary_cta_label',
      'continue_cta_label',
      'projects_cta_label',
      'safety_disclaimer',
    ] as const) {
      if (col in data) {
        normalized[col] = data[col] ? String(data[col]) : null;
      }
    }
    if ('ui_config' in data) {
      normalized.ui_config = JSON.stringify(normalizeUiConfig(data.ui_config));
    }

    const sets: string[] = [];
    const vals: unknown[] = [id];
    for (const [k, v] of Object.entries(normalized)) {
      vals.push(v);
      sets.push(k === 'ui_config' ? `${k} = $${vals.length}::jsonb` : `${k} = $${vals.length}`);
    }
    let updatedRow: any = null;
    if (sets.length > 0) {
      sets.push('updated_at = now()');
      const { rows } = await pool.query(
        `UPDATE public.learning_routes
         SET ${sets.join(', ')}
         WHERE id = $1
         RETURNING *, subtitle AS tagline, order_index AS sort_order, project_program_id AS default_project_id`,
        vals
      );
      updatedRow = rows[0] || null;
    } else if (!Array.isArray(data.projects)) {
      throw new Error('No updatable fields provided');
    }

    if (Array.isArray(data.projects)) {
      await RoutesService.adminSetRouteProjects(id, data.projects as any[]);
      if (!updatedRow) {
        const { rows } = await pool.query(
          `SELECT *, subtitle AS tagline, order_index AS sort_order, project_program_id AS default_project_id
           FROM public.learning_routes WHERE id = $1`,
          [id]
        );
        updatedRow = rows[0] || null;
      }
    }
    return updatedRow;
  }

  static async adminListRouteNodes(routeId: string) {
    const { rows } = await pool.query(
      `SELECT n.*,
              c.slug AS linked_course_slug,
              c.title AS linked_course_title,
              ch.chapter_number AS linked_chapter_number,
              ch.title AS linked_chapter_title,
              ap.slug AS linked_project_slug,
              ap.title AS linked_project_title
       FROM public.learning_route_nodes n
       LEFT JOIN public.courses c ON c.id = n.linked_course_id
       LEFT JOIN public.chapters ch ON ch.id = n.linked_chapter_id
       LEFT JOIN public.apprenticeship_programs ap ON ap.id = n.linked_program_id
       WHERE n.route_id = $1
       ORDER BY n.order_index ASC, n.created_at ASC`,
      [routeId]
    );
    return rows;
  }

  static async adminUpsertRouteNode(routeId: string, data: Record<string, any>) {
    const title = String(data.title || '').trim();
    if (!title) throw new Error('Node title is required');
    const id = data.id ? String(data.id).trim() : null;
    const resources = Array.isArray(data.resources_json) ? data.resources_json : [];
    const metadata = data.metadata_json && typeof data.metadata_json === 'object' ? data.metadata_json : {};

    const params = [
      routeId,
      data.parent_node_id || null,
      data.unit_label || null,
      data.node_kind || 'roadmap_topic',
      title,
      data.subtitle || null,
      data.description_md || null,
      data.icon_name || 'sparkles',
      data.accent_tone || 'primary',
      data.layout_lane || 'auto',
      Number(data.order_index ?? 10),
      data.linked_course_id || null,
      data.linked_chapter_id || null,
      data.linked_program_id || null,
      data.linked_stage_number ? Number(data.linked_stage_number) : null,
      data.custom_url || null,
      data.click_behavior === 'navigate' ? 'navigate' : 'inspector',
      JSON.stringify(resources),
      JSON.stringify(metadata),
      data.is_published !== false,
    ];

    if (id) {
      const { rows } = await pool.query(
        `UPDATE public.learning_route_nodes
         SET parent_node_id = $2,
             unit_label = $3,
             node_kind = $4,
             title = $5,
             subtitle = $6,
             description_md = $7,
             icon_name = $8,
             accent_tone = $9,
             layout_lane = $10,
             order_index = $11,
             linked_course_id = $12,
             linked_chapter_id = $13,
             linked_program_id = $14,
             linked_stage_number = $15,
             custom_url = $16,
             click_behavior = $17,
             resources_json = $18::jsonb,
             metadata_json = $19::jsonb,
             is_published = $20,
             updated_at = now()
         WHERE id = $21 AND route_id = $1
         RETURNING *`,
        [...params, id]
      );
      return rows[0];
    }

    const { rows } = await pool.query(
      `INSERT INTO public.learning_route_nodes
         (route_id, parent_node_id, unit_label, node_kind, title, subtitle, description_md,
          icon_name, accent_tone, layout_lane, order_index, linked_course_id, linked_chapter_id,
          linked_program_id, linked_stage_number, custom_url, click_behavior, resources_json, metadata_json, is_published)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,$19::jsonb,$20)
       RETURNING *`,
      params
    );
    return rows[0];
  }

  static async adminDeleteRouteNode(nodeId: string) {
    await pool.query(`DELETE FROM public.learning_route_nodes WHERE id = $1`, [nodeId]);
    return { success: true };
  }

  static async adminListRouteBanners(routeId: string) {
    const { rows } = await pool.query(
      `SELECT * FROM public.learning_route_banners
       WHERE route_id = $1
       ORDER BY order_index ASC, created_at ASC`,
      [routeId]
    );
    return rows;
  }

  static async adminUpsertRouteBanner(routeId: string, data: Record<string, any>) {
    const title = String(data.title || '').trim();
    if (!title) throw new Error('Banner title is required');
    const id = data.id ? String(data.id).trim() : null;
    const params = [
      routeId,
      title,
      data.body || null,
      data.badge_label || null,
      ['info', 'reward', 'success', 'warning'].includes(data.tone) ? data.tone : 'info',
      ['top', 'between_sections', 'before_projects'].includes(data.placement) ? data.placement : 'top',
      data.cta_label || null,
      data.cta_action_type || 'none',
      data.cta_target || null,
      Number(data.order_index ?? 1),
      data.is_active !== false,
    ];

    if (id) {
      const { rows } = await pool.query(
        `UPDATE public.learning_route_banners
         SET title = $2,
             body = $3,
             badge_label = $4,
             tone = $5,
             placement = $6,
             cta_label = $7,
             cta_action_type = $8,
             cta_target = $9,
             order_index = $10,
             is_active = $11,
             updated_at = now()
         WHERE id = $12 AND route_id = $1
         RETURNING *`,
        [...params, id]
      );
      return rows[0];
    }

    const { rows } = await pool.query(
      `INSERT INTO public.learning_route_banners
         (route_id, title, body, badge_label, tone, placement, cta_label, cta_action_type, cta_target, order_index, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      params
    );
    return rows[0];
  }

  static async adminDeleteRouteBanner(bannerId: string) {
    await pool.query(`DELETE FROM public.learning_route_banners WHERE id = $1`, [bannerId]);
    return { success: true };
  }

  static async adminListSpellbook() {
    const { rows } = await pool.query(
      `SELECT slug,
              slug AS id,
              course_id,
              chapter_number,
              title,
              category,
              category AS topic_tag,
              summary_md,
              code_snippet,
              language,
              order_index,
              order_index AS sort_order
       FROM public.spellbook_cards
       ORDER BY order_index ASC, title ASC`
    );
    return rows;
  }

  static async adminUpsertSpellbookCard(data: {
    slug: string;
    title: string;
    category?: string;
    topic_tag?: string;
    course_id?: string | null;
    chapter_number?: number;
    summary_md: string;
    code_snippet?: string | null;
    language?: string;
    order_index?: number;
    sort_order?: number;
  }) {
    const category = data.category ?? data.topic_tag ?? 'general';
    const orderIndex = data.order_index ?? data.sort_order ?? 10;

    const { rows } = await pool.query(
      `INSERT INTO public.spellbook_cards
         (slug, course_id, chapter_number, title, category, summary_md, code_snippet, language, order_index)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (slug) DO UPDATE SET
         course_id = COALESCE(EXCLUDED.course_id, public.spellbook_cards.course_id),
         chapter_number = EXCLUDED.chapter_number,
         title = EXCLUDED.title,
         category = EXCLUDED.category,
         summary_md = EXCLUDED.summary_md,
         code_snippet = EXCLUDED.code_snippet,
         language = EXCLUDED.language,
         order_index = EXCLUDED.order_index
       RETURNING *, slug AS id, category AS topic_tag, order_index AS sort_order`,
      [
        data.slug.trim().toLowerCase(),
        data.course_id || null,
        data.chapter_number ?? 1,
        data.title.trim(),
        category,
        data.summary_md,
        data.code_snippet || null,
        data.language || 'typescript',
        orderIndex,
      ]
    );
    return rows[0];
  }

  static async adminDeleteSpellbookCard(slug: string) {
    await pool.query(`DELETE FROM public.spellbook_cards WHERE slug = $1`, [slug]);
    return { success: true };
  }
}
