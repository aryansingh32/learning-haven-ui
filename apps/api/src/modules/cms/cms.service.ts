import { pool } from '../../config/database';
import logger from '../../config/logger';
import { CacheService } from '../core/services/cache.service';

export interface CmsPageRecord {
  page_key: string;
  route_path: string;
  title: string;
  category: string;
  description: string | null;
  is_enabled: boolean;
  content_json: Record<string, any>;
  updated_at?: string;
}

const CMS_CACHE_KEY_ALL = 'cms:pages:public:v1';
const CMS_CACHE_PREFIX = 'cms:page:v1:';
const CMS_CACHE_TTL = 180;

const MISSING_TABLE_CODES = new Set(['42P01', '3F000']);

export const CMS_PAGE_DEFAULTS: Record<string, CmsPageRecord> = {
  site_shell: {
    page_key: 'site_shell',
    route_path: '*',
    title: 'Global Branding, Header & Navigation',
    category: 'Global Shell & Auth',
    description: 'Brand identity, tagline, sidebar/drawer navigation labels, and default pinned shortcuts.',
    is_enabled: true,
    content_json: {
      brandName: 'Forge',
      tagline: 'From zero to hired',
      defaultPins: ['/topics', '/resume'],
      primaryNav: [
        { to: '/dashboard', label: 'Home' },
        { to: '/courses', label: 'Learn' },
        { to: '/topics', label: 'Practice' },
        { to: '/projects', label: 'Build' },
        { to: '/test-series', label: 'Tests' },
        { to: '/ai-coach', label: 'Mentor' },
        { to: '/profile', label: 'Profile' },
        { to: '/folio', label: 'Forge Folio' },
      ],
      careerNav: [
        { to: '/jobs', label: 'Jobs' },
        { to: '/resume', label: 'Resume' },
        { to: '/certificates', label: 'Certificates' },
        { to: '/referrals', label: 'Referrals' },
        { to: '/subscription', label: 'Billing' },
        { to: '/settings', label: 'Settings' },
      ],
      guestNav: {
        learnLabel: 'Learn',
        routesLabel: 'Routes',
        folioLabel: 'Forge Folio',
        signInLabel: 'Sign in',
        signUpLabel: 'Start free',
      },
    },
  },
  landing: {
    page_key: 'landing',
    route_path: '/',
    title: 'Public Marketing Landing Page',
    category: 'Global Shell & Auth',
    description: 'Hero copy, typing goal phrases, module showcase, journey steps, mentor demo conversation, and footer.',
    is_enabled: true,
    content_json: {
      heroHeadline: 'Come in raw. Leave job-ready.',
      heroSubtitle: 'Learn fundamentals by writing code first, build real projects, and stress-test them against failures.',
      heroTrialNote: 'Chapter 1 of every course is free to try. No card required.',
      primaryCta: 'Start learning free',
      secondaryCta: 'Explore Backend Route',
      goals: ['ship an idempotent API', 'build a Calculator CLI', 'crack mock assessments', 'land your first engineering role'],
      ecosystemHeading: 'One workshop from zero to hired',
      journeyHeading: 'How every skill turns into proof',
      mentorHeading: 'Stuck at 2 AM? Ask the Mentor.',
      buildShowcaseHeading: 'Build your own X.',
      buildShowcaseSubheading: 'Two ways to ship. One standard of proof.',
      closingHeadline: 'Your first chapter is waiting.',
      closingCta: 'Create free account',
    },
  },
  auth: {
    page_key: 'auth',
    route_path: '/signin & /signup',
    title: 'Sign In & Sign Up Screens',
    category: 'Global Shell & Auth',
    description: 'Auth showcase headline, highlight pills, preview callout, and sign-in/sign-up titles.',
    is_enabled: true,
    content_json: {
      showcaseHeadline: 'Built for CS students who want to get hired.',
      showcaseQuote: 'Stop collecting certificates from passive videos. Ship code that survives concurrency and crashes.',
      previewBadge: 'Chapter 1 free preview',
      highlightRow1: ['TypeScript & PostgreSQL', 'Real Docker Runner', 'Concurrency Attacks', 'Forge Folio'],
      highlightRow2: ['Socratic AI Mentor', 'Verified Projects', 'Mock Assessments', 'Portfolio Export'],
      signInTitle: 'Welcome back',
      signInSubtitle: 'Pick up right where you left off in your route.',
      signUpTitle: 'Create your account',
      signUpSubtitle: 'Start free with Chapter 1 preview.',
    },
  },
  dashboard: {
    page_key: 'dashboard',
    route_path: '/dashboard',
    title: 'Learner Home Dashboard',
    category: 'Learning & Routes',
    description: 'Dashboard greetings, default featured route slug, first-time starter hints, and project spotlight copy.',
    is_enabled: true,
    content_json: {
      defaultRouteSlug: 'backend',
      greetingSubtitles: {
        newLearner: 'Start with one small win today.',
        returningLearner: 'Pick up where you left off.',
      },
      routeCardBadge: 'Active engineering route',
      openRouteCta: 'Open route',
      folioCta: 'Forge Folio',
      missionSection: {
        defaultCourseTitle: 'Your Learning Path',
        continueCta: 'Continue chapter',
        choosePathCta: 'Choose your path',
        trialHint: 'Chapter 1 of every course is free to try',
      },
      spotlight: {
        heading: 'Build real projects, not just tutorials.',
        bullets: [
          'Write HTTP endpoints and PostgreSQL schemas step by step',
          'Watch your service get attacked under load in break rounds',
          'Inspect failure logs and verify fixes in a hardened runner',
        ],
      },
    },
  },
  learn_catalog: {
    page_key: 'learn_catalog',
    route_path: '/courses',
    title: 'Learn Catalog Page',
    category: 'Learning & Routes',
    description: 'Page header, filter tabs, route card copy labels, build challenges showcase heading, and mentor banner.',
    is_enabled: true,
    content_json: {
      pageTitle: 'Learn',
      pageDescription: 'Pick a structured engineering route or explore standalone courses, projects, and pattern cards.',
      routesSectionTitle: 'Engineering routes',
      routesSectionSubtitle: 'Ordered concept-first paths ending in attack-tested real backend systems.',
      activeRouteBadge: 'Active route · V1',
      comingSoonBadge: 'Coming soon',
      comingSoonNote: 'Opens in an upcoming release',
      freePreviewPill: 'Ch 1 & Round 1 free',
      challengesSectionTitle: 'Build challenges',
      challengesSectionBadge: 'Most loved · Hands-on workshop',
      mentorBannerTitle: 'Not sure where to start?',
      mentorBannerBody: 'Ask the Mentor to match a course or route to your current background.',
      mentorBannerCta: 'Ask AI Mentor',
    },
  },
  all_paths: {
    page_key: 'all_paths',
    route_path: '/courses/all',
    title: 'All Learning Paths & Bundles',
    category: 'Learning & Routes',
    description: 'Headers, filter sort captions, and curated bundles heading for /courses/all.',
    is_enabled: true,
    content_json: {
      pageTitle: 'All learning paths & roadmaps',
      pageDescription: 'Browse every published course, route milestone, and bundle across the curriculum.',
      bundlesHeading: 'Curated bundles',
    },
  },
  route_overview: {
    page_key: 'route_overview',
    route_path: '/routes/:slug',
    title: 'Engineering Route Canvas & Overview',
    category: 'Learning & Routes',
    description: 'Back link label, tab names, map header caption, summary section titles, and guest gate prompt.',
    is_enabled: true,
    content_json: {
      fallbackDefaultSlug: 'backend',
      backToLearnLabel: 'Back to Learn',
      learningPathTabLabel: 'Learning Path',
      projectsTabLabel: 'Projects',
      mapHeadingFallback: 'Exploration Map',
      mapHintText: 'Drag to explore · Scroll or pinch to zoom · Click any beacon',
      whatYouBuildHeading: "What you'll build",
      coursesHeading: 'Courses in this route',
      defenseLifecycleHeading: 'Project defense lifecycle',
      guestDialogTitle: 'Sign in to unlock server execution and chapters',
      guestDialogBody: 'Chapter 1 opens right away without an account. Sign in to run server tests, unlock remaining chapters, and save project stages.',
    },
  },
  chapter_experience: {
    page_key: 'chapter_experience',
    route_path: '/chapter/:id & /course/:id/chapters',
    title: 'Chapter Lesson, Sticky Bar & Syllabus',
    category: 'Learning & Routes',
    description: 'Chapter start CTA, workspace tab names, paywall/unlock copy, Forge Folio drawer labels, and syllabus headings.',
    is_enabled: true,
    content_json: {
      roadmapLabel: 'Learn roadmap',
      folioLabel: 'Forge Folio',
      mockTestLabel: 'Mock test',
      startJourneyLabel: 'Start Your Journey',
      coverListHeading: "What you'll cover",
      unlockCourseTitle: 'Unlock the Full Course',
      workspaceTabs: {
        instructions: 'Instructions',
        contract: 'Contract',
        hints: 'Hints',
        tutorial: 'Tutorial',
      },
      folioProBannerTitle: 'Forge Folio is set to Pro',
      folioProBannerBody: 'Your platform administrator enabled Pro-only access for Pattern Cards, Chapter Notes, Highlights, and PDF export.',
    },
  },
  build_challenges: {
    page_key: 'build_challenges',
    route_path: '/projects & /projects/:slug',
    title: 'Build Challenges & Workspace IDE',
    category: 'Projects & Workspace',
    description: 'Catalog headings, supported language metadata, how-it-works guides, and project workspace labels.',
    is_enabled: true,
    content_json: {
      pageTitle: 'Build challenges',
      pageDescription: 'Build real engineering systems from scratch with automated stage checks and failure simulation.',
      searchPlaceholder: 'Search projects (e.g. Payments, CLI, Shell)...',
      languages: ['typescript', 'javascript', 'python', 'go', 'rust', 'java'],
      difficulties: ['easy', 'medium', 'hard'],
      betaFreeLabel: 'Free in beta',
      version1Banner: 'This is Version 1. Next we will try to break it.',
      defaultSafetyDisclaimer: 'Simulation sandbox · No real money · No real UPI · No bank integrations',
      breakUpsellNote: 'Unlock advanced Break Rounds with a Pro plan to test crash recovery and high-volume pagination under load.',
      solutionUnlockNote: 'After 3 failed Submit attempts, the reference solution unlocks so you can compare approaches.',
    },
  },
  practice_and_tests: {
    page_key: 'practice_and_tests',
    route_path: '/topics, /test-series & /mock-test',
    title: 'Practice, Mock Tests & CBT Assessments',
    category: 'Practice & Assessments',
    description: 'Practice topics heading, difficulty labels, mock test instructions, and CBT legends.',
    is_enabled: true,
    content_json: {
      practiceTitle: 'Practice',
      practiceDescription: 'Sharpen problem-solving speed across curated topics and interview patterns.',
      mockTestTitle: 'Mock Test',
      mockTestIntro: "A timed test pulling questions from chapters you've covered in this course. Your score and review are saved to Forge Folio.",
      testSeriesTitle: 'Test Series',
      testSeriesDescription: 'Full-length placement and aptitude assessments modeled on real hiring exams.',
    },
  },
  careers_and_community: {
    page_key: 'careers_and_community',
    route_path: '/jobs, /apprenticeship, /community, /resume, /profile & /certificates',
    title: 'Jobs, Apprenticeships, Resume, Profile & Certificates',
    category: 'Career, Pricing & Campus',
    description: 'Headers, tab names, apprenticeship benefit cards, community empty state, and certificate verification copy.',
    is_enabled: true,
    content_json: {
      jobsTitle: 'Jobs & Internships',
      jobsDescription: 'Curated engineering roles where verified projects speak louder than resume buzzwords.',
      apprenticeshipBenefits: [
        'Build production modules reviewed directly against real rubrics',
        'Defend your architecture under simulated concurrency and crash testing',
        'Earn verifiable project certificates and recruiter-ready evidence',
        'Track every completed stage inside your public portfolio',
      ],
      communityTitle: 'Community',
      communityPrivateNote: "Only your college sees what's here.",
      resumeTitle: 'Resume Studio',
      profileTitle: 'Developer Profile',
      certificatesTitle: 'Verified Certificates',
      certificateAuthenticCopy: 'This certificate was issued by Forge and verified from live completion records.',
    },
  },
  referrals: {
    page_key: 'referrals',
    route_path: '/referrals',
    title: 'Referrals & Rewards Page',
    category: 'Career, Pricing & Campus',
    description: 'Referral headline, how-it-works steps, and reward tiers using live system settings reward & withdrawal values.',
    is_enabled: true,
    content_json: {
      pageTitle: 'Invite friends & earn rewards',
      pageDescription: 'Share your referral link with classmates. Rewards credit to your wallet once they verify their account and pick a qualifying plan.',
      tiers: [
        { name: 'Bronze', min: 0, max: 4, bonus: 'Base reward' },
        { name: 'Silver', min: 5, max: 14, bonus: '+15% tier bonus' },
        { name: 'Gold', min: 15, max: 29, bonus: '+30% tier bonus' },
        { name: 'Platinum', min: 30, max: 999, bonus: '+50% partner bonus' },
      ],
    },
  },
  pricing_and_billing: {
    page_key: 'pricing_and_billing',
    route_path: '/pricing, /subscription & /billing/invoices',
    title: 'Pricing, Plans, Subscription & GST Invoices',
    category: 'Career, Pricing & Campus',
    description: 'Pricing hero, FAQs, guarantee list, single-course note, and GST invoice seller details.',
    is_enabled: true,
    content_json: {
      heroTitle: 'Simple pricing. Serious results.',
      heroSubtitle: 'Start free with Chapter 1 and Break Round 1. Upgrade anytime for full courses, advanced stress rounds, and mock tests.',
      singleCourseHeading: 'Only need one course?',
      guarantees: [
        'Instant access to unlocked chapters and sandboxes',
        'No hidden auto-renewal traps',
        'GST-compliant receipts for every transaction',
      ],
      faqs: [
        { q: 'What can I try before paying?', a: 'Chapter 1 of every course and Break Round 1 of active routes run free without a card.' },
        { q: 'Can I cancel anytime?', a: 'Yes. Manage your billing status directly from Billing settings anytime.' },
        { q: 'Do my code drafts stay saved?', a: 'Yes. All drafts and Forge Folio notes stay accessible on your account.' },
      ],
      subscriptionTitle: 'Billing & Plan',
      invoiceDisclaimer: 'Computer-generated GST tax invoice issued by Forge Learning Haven.',
    },
  },
  ai_coach_and_onboarding: {
    page_key: 'ai_coach_and_onboarding',
    route_path: '/ai-coach & /onboarding',
    title: 'AI Mentor & Onboarding Flow',
    category: 'Career, Pricing & Campus',
    description: 'AI Mentor title and upgrade copy plus dynamic onboarding tracks and weekly goal parameters.',
    is_enabled: true,
    content_json: {
      mentorTitle: 'AI Mentor',
      mentorSubtitle: 'Socratic debugging help grounded in your current lesson, contract, and test stderr.',
      mentorUpgradeCopy: 'Unlock higher daily mentor limits and deep architecture walkthroughs with Pro.',
      onboardingTitle: 'Customize your path',
      careerTracks: [
        { id: 'backend', label: 'Backend Engineering', description: 'HTTP APIs, PostgreSQL transactions, concurrency & resilience' },
        { id: 'fullstack', label: 'Full-Stack Product', description: 'TypeScript APIs paired with modern reactive web interfaces' },
        { id: 'dsa_placement', label: 'Interview & DSA Prep', description: 'Pattern-based coding problems, mock tests, and timed rounds' },
      ],
    },
  },
  campus_and_settings: {
    page_key: 'campus_and_settings',
    route_path: '/college & /settings',
    title: 'Campus Portal & Account Settings',
    category: 'Career, Pricing & Campus',
    description: 'College student onboarding empty states, score feedback bands, and Settings tab headings.',
    is_enabled: true,
    content_json: {
      collegeUnlinkedTitle: 'Connect to your college workspace',
      collegeUnlinkedSteps: [
        'Ask your placement cell or faculty coordinator for your college invite code',
        'Submit a join request with your institutional roll number',
        'Once approved, assigned courses, tests, and placement drives appear automatically',
      ],
      scoreEncouragements: [
        { minPct: 85, label: 'Strong performance — ready for proctored interviews.' },
        { minPct: 60, label: 'Solid baseline — review missed edge cases in detail.' },
        { minPct: 0, label: 'Keep practicing — revisit chapter walkthroughs and retry.' },
      ],
      settingsTitle: 'Settings',
    },
  },
};

function isPlainObj(v: unknown): v is Record<string, any> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function deepMergeObjects(base: Record<string, any>, override: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = { ...base };
  for (const [key, val] of Object.entries(override)) {
    if (val === undefined || val === null) continue;
    if (Array.isArray(val)) {
      out[key] = val;
    } else if (isPlainObj(val) && isPlainObj(out[key])) {
      out[key] = deepMergeObjects(out[key], val);
    } else {
      out[key] = val;
    }
  }
  return out;
}

function mergePageRow(defaultRec: CmsPageRecord, row?: any): CmsPageRecord {
  if (!row) return defaultRec;
  const content =
    row.content_json && typeof row.content_json === 'object'
      ? deepMergeObjects(defaultRec.content_json, row.content_json)
      : defaultRec.content_json;
  return {
    page_key: row.page_key || defaultRec.page_key,
    route_path: row.route_path || defaultRec.route_path,
    title: row.title || defaultRec.title,
    category: row.category || defaultRec.category,
    description: row.description ?? defaultRec.description,
    is_enabled: typeof row.is_enabled === 'boolean' ? row.is_enabled : defaultRec.is_enabled,
    content_json: content,
    updated_at: row.updated_at,
  };
}

export class CmsService {
  static async listPublicPages(): Promise<Record<string, CmsPageRecord>> {
    const cached = await CacheService.get<Record<string, CmsPageRecord>>(CMS_CACHE_KEY_ALL);
    if (cached) return cached;

    const merged: Record<string, CmsPageRecord> = { ...CMS_PAGE_DEFAULTS };
    try {
      const { rows } = await pool.query(
        'SELECT page_key, route_path, title, category, description, is_enabled, content_json, updated_at FROM public.cms_pages ORDER BY category, page_key'
      );
      for (const row of rows) {
        const key = String(row.page_key);
        const def = CMS_PAGE_DEFAULTS[key] || {
          page_key: key,
          route_path: row.route_path || '/',
          title: row.title || key,
          category: row.category || 'Custom',
          description: row.description || null,
          is_enabled: true,
          content_json: {},
        };
        merged[key] = mergePageRow(def, row);
      }
    } catch (err: any) {
      if (!MISSING_TABLE_CODES.has(err?.code ?? '')) {
        logger.error('listPublicPages error:', err);
      }
    }

    await CacheService.set(CMS_CACHE_KEY_ALL, merged, CMS_CACHE_TTL).catch(() => {});
    return merged;
  }

  static async getPublicPage(pageKey: string): Promise<CmsPageRecord | null> {
    const key = (pageKey || '').trim();
    if (!key) return null;

    const cached = await CacheService.get<CmsPageRecord>(`${CMS_CACHE_PREFIX}${key}`);
    if (cached) return cached;

    const def = CMS_PAGE_DEFAULTS[key];
    try {
      const { rows } = await pool.query(
        'SELECT page_key, route_path, title, category, description, is_enabled, content_json, updated_at FROM public.cms_pages WHERE page_key = $1 LIMIT 1',
        [key]
      );
      if (rows[0]) {
        const rec = mergePageRow(
          def || {
            page_key: key,
            route_path: rows[0].route_path || '/',
            title: rows[0].title || key,
            category: rows[0].category || 'Custom',
            description: rows[0].description || null,
            is_enabled: true,
            content_json: {},
          },
          rows[0]
        );
        await CacheService.set(`${CMS_CACHE_PREFIX}${key}`, rec, CMS_CACHE_TTL).catch(() => {});
        return rec;
      }
    } catch (err: any) {
      if (!MISSING_TABLE_CODES.has(err?.code ?? '')) {
        logger.error('getPublicPage error:', { key, err });
      }
    }

    return def ?? null;
  }

  static async listAdminPages(): Promise<Array<CmsPageRecord & { has_default: boolean }>> {
    const all = await this.listPublicPages();
    return Object.values(all).map((p) => ({
      ...p,
      has_default: Boolean(CMS_PAGE_DEFAULTS[p.page_key]),
    }));
  }

  static async upsertAdminPage(
    pageKey: string,
    payload: {
      title?: string;
      route_path?: string;
      category?: string;
      description?: string | null;
      is_enabled?: boolean;
      content_json?: Record<string, any>;
    },
    adminId?: string | null
  ): Promise<CmsPageRecord> {
    const key = pageKey.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    const def = CMS_PAGE_DEFAULTS[key];
    const existing = await this.getPublicPage(key);

    const title = (payload.title ?? existing?.title ?? def?.title ?? key).trim();
    const routePath = (payload.route_path ?? existing?.route_path ?? def?.route_path ?? '/').trim();
    const category = (payload.category ?? existing?.category ?? def?.category ?? 'Custom').trim();
    const description = payload.description !== undefined ? payload.description : (existing?.description ?? def?.description ?? null);
    const isEnabled = typeof payload.is_enabled === 'boolean' ? payload.is_enabled : (existing?.is_enabled ?? true);
    const contentJson =
      payload.content_json && typeof payload.content_json === 'object'
        ? payload.content_json
        : (existing?.content_json ?? def?.content_json ?? {});

    const { rows } = await pool.query(
      `INSERT INTO public.cms_pages (page_key, route_path, title, category, description, is_enabled, content_json, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, now())
       ON CONFLICT (page_key) DO UPDATE SET
         route_path = EXCLUDED.route_path,
         title = EXCLUDED.title,
         category = EXCLUDED.category,
         description = EXCLUDED.description,
         is_enabled = EXCLUDED.is_enabled,
         content_json = EXCLUDED.content_json,
         updated_by = EXCLUDED.updated_by,
         updated_at = now()
       RETURNING page_key, route_path, title, category, description, is_enabled, content_json, updated_at`,
      [key, routePath, title, category, description, isEnabled, JSON.stringify(contentJson), adminId || null]
    );

    await CacheService.del(CMS_CACHE_KEY_ALL).catch(() => {});
    await CacheService.del(`${CMS_CACHE_PREFIX}${key}`).catch(() => {});

    return rows[0];
  }

  static async resetAdminPage(pageKey: string, adminId?: string | null): Promise<CmsPageRecord | null> {
    const def = CMS_PAGE_DEFAULTS[pageKey];
    if (!def) return null;
    return this.upsertAdminPage(
      pageKey,
      {
        title: def.title,
        route_path: def.route_path,
        category: def.category,
        description: def.description,
        is_enabled: def.is_enabled,
        content_json: def.content_json,
      },
      adminId
    );
  }
}
