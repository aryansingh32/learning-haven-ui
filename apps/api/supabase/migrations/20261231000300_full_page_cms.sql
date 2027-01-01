-- Full Per-Page CMS & System Settings Defaults
-- Allows Admin Panel to manage copy, headings, labels, FAQs, steps, navigation, and toggles for every page.

CREATE TABLE IF NOT EXISTS public.cms_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  page_key TEXT NOT NULL UNIQUE,
  route_path TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  description TEXT,
  is_enabled BOOLEAN NOT NULL DEFAULT true,
  content_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cms_pages_category_key
  ON public.cms_pages (category, page_key);

ALTER TABLE public.cms_pages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read cms_pages" ON public.cms_pages;
CREATE POLICY "Public read cms_pages" ON public.cms_pages
  FOR SELECT USING (true);

GRANT SELECT ON public.cms_pages TO anon, authenticated;

-- Seed default catalog_layout and referral_min_withdrawal in system_settings if absent
INSERT INTO public.system_settings (key, value, description)
VALUES
  (
    'catalog_layout',
    '{
      "heroSlides": [
        {
          "id": "backend-hero",
          "badge": "Guided Engineering",
          "title": "Build backend systems that survive real failure",
          "subtitle": "Write TypeScript and PostgreSQL first, then stress-test your server.",
          "ctaText": "Explore Backend Route",
          "ctaLink": "/routes/backend"
        }
      ],
      "sliderBanners": [],
      "sections": {
        "universities": { "visible": false, "text": "Engineering standards built for production teams", "partners": [] },
        "categories": { "visible": true, "title": "Explore topics", "items": ["Backend", "Databases", "DSA", "Systems"] },
        "careers": {
          "visible": true,
          "title": "Role-based routes",
          "subtitle": "Follow an ordered path from fundamentals to deployable proof.",
          "cards": [
            { "title": "Backend Engineer", "role": "Node.js & PostgreSQL", "salary": "Hands-on project route", "link": "/routes/backend" }
          ]
        },
        "newAndPopular": { "visible": true, "title": "Popular courses" }
      }
    }'::jsonb,
    'Learn catalog layout & sections configured from Admin'
  ),
  (
    'referral_min_withdrawal',
    '100'::jsonb,
    'Minimum UPI referral wallet withdrawal threshold in INR'
  )
ON CONFLICT (key) DO NOTHING;

-- Seed all 15 per-page CMS entries idempotently (Admin edits remain preserved)
INSERT INTO public.cms_pages (page_key, route_path, title, category, description, is_enabled, content_json)
VALUES
  (
    'site_shell',
    '*',
    'Global Branding, Header & Navigation',
    'Global Shell & Auth',
    'Brand identity, tagline, sidebar/drawer navigation labels, and default pinned shortcuts.',
    true,
    '{
      "brandName": "Forge",
      "tagline": "From zero to hired",
      "defaultPins": ["/topics", "/resume"],
      "primaryNav": [
        { "to": "/dashboard", "label": "Home" },
        { "to": "/courses", "label": "Learn" },
        { "to": "/topics", "label": "Practice" },
        { "to": "/projects", "label": "Build" },
        { "to": "/test-series", "label": "Tests" },
        { "to": "/ai-coach", "label": "Mentor" },
        { "to": "/profile", "label": "Profile" },
        { "to": "/folio", "label": "Forge Folio" }
      ],
      "careerNav": [
        { "to": "/jobs", "label": "Jobs" },
        { "to": "/apprenticeship", "label": "Apprenticeships" },
        { "to": "/resume", "label": "Resume" },
        { "to": "/certificates", "label": "Certificates" },
        { "to": "/referrals", "label": "Referrals" },
        { "to": "/subscription", "label": "Billing" },
        { "to": "/settings", "label": "Settings" }
      ],
      "guestNav": {
        "learnLabel": "Learn",
        "routesLabel": "Routes",
        "folioLabel": "Forge Folio",
        "signInLabel": "Sign in",
        "signUpLabel": "Start free"
      }
    }'::jsonb
  ),
  (
    'landing',
    '/',
    'Public Marketing Landing Page',
    'Global Shell & Auth',
    'Hero copy, typing goal phrases, module showcase, journey steps, mentor demo conversation, and footer.',
    true,
    '{
      "heroHeadline": "Come in raw. Leave job-ready.",
      "heroSubtitle": "Learn fundamentals by writing code first, build real projects, and stress-test them against failures.",
      "heroTrialNote": "Chapter 1 of every course is free to try. No card required.",
      "primaryCta": "Start learning free",
      "secondaryCta": "Explore Backend Route",
      "goals": ["ship an idempotent API", "build a Calculator CLI", "crack mock assessments", "land your first engineering role"],
      "ecosystemHeading": "One workshop from zero to hired",
      "journeyHeading": "How every skill turns into proof",
      "mentorHeading": "Stuck at 2 AM? Ask the Mentor.",
      "buildShowcaseHeading": "Build your own X.",
      "buildShowcaseSubheading": "Two ways to ship. One standard of proof.",
      "closingHeadline": "Your first chapter is waiting.",
      "closingCta": "Create free account"
    }'::jsonb
  ),
  (
    'auth',
    '/signin & /signup',
    'Sign In & Sign Up Screens',
    'Global Shell & Auth',
    'Auth showcase headline, highlight pills, preview callout, and sign-in/sign-up titles.',
    true,
    '{
      "showcaseHeadline": "Built for CS students who want to get hired.",
      "showcaseQuote": "Stop collecting certificates from passive videos. Ship code that survives concurrency and crashes.",
      "previewBadge": "Chapter 1 free preview",
      "highlightRow1": ["TypeScript & PostgreSQL", "Real Docker Runner", "Concurrency Attacks", "Forge Folio"],
      "highlightRow2": ["Socratic AI Mentor", "Verified Projects", "Mock Assessments", "Portfolio Export"],
      "signInTitle": "Welcome back",
      "signInSubtitle": "Pick up right where you left off in your route.",
      "signUpTitle": "Create your account",
      "signUpSubtitle": "Start free with Chapter 1 preview."
    }'::jsonb
  ),
  (
    'dashboard',
    '/dashboard',
    'Learner Home Dashboard',
    'Learning & Routes',
    'Dashboard greetings, default featured route slug, first-time starter hints, and project spotlight copy.',
    true,
    '{
      "defaultRouteSlug": "backend",
      "greetingSubtitles": {
        "newLearner": "Start with one small win today.",
        "returningLearner": "Pick up where you left off."
      },
      "routeCardBadge": "Active engineering route",
      "openRouteCta": "Open route",
      "folioCta": "Forge Folio",
      "missionSection": {
        "defaultCourseTitle": "Your Learning Path",
        "continueCta": "Continue chapter",
        "choosePathCta": "Choose your path",
        "trialHint": "Chapter 1 of every course is free to try"
      },
      "spotlight": {
        "heading": "Build real projects, not just tutorials.",
        "bullets": [
          "Write HTTP endpoints and PostgreSQL schemas step by step",
          "Watch your service get attacked under load in break rounds",
          "Inspect failure logs and verify fixes in a hardened runner"
        ]
      }
    }'::jsonb
  ),
  (
    'learn_catalog',
    '/courses',
    'Learn Catalog Page',
    'Learning & Routes',
    'Page header, filter tabs, route card copy labels, build challenges showcase heading, and mentor banner.',
    true,
    '{
      "pageTitle": "Learn",
      "pageDescription": "Pick a structured engineering route or explore standalone courses, projects, and pattern cards.",
      "routesSectionTitle": "Engineering routes",
      "routesSectionSubtitle": "Ordered concept-first paths ending in attack-tested real backend systems.",
      "activeRouteBadge": "Active route · V1",
      "comingSoonBadge": "Coming soon",
      "comingSoonNote": "Opens in an upcoming release",
      "freePreviewPill": "Ch 1 & Round 1 free",
      "challengesSectionTitle": "Build challenges",
      "challengesSectionBadge": "Most loved · Hands-on workshop",
      "mentorBannerTitle": "Not sure where to start?",
      "mentorBannerBody": "Ask the Mentor to match a course or route to your current background.",
      "mentorBannerCta": "Ask AI Mentor"
    }'::jsonb
  ),
  (
    'all_paths',
    '/courses/all',
    'All Learning Paths & Bundles',
    'Learning & Routes',
    'Headers, filter sort captions, and curated bundles heading for /courses/all.',
    true,
    '{
      "pageTitle": "All learning paths & roadmaps",
      "pageDescription": "Browse every published course, route milestone, and bundle across the curriculum.",
      "bundlesHeading": "Curated bundles"
    }'::jsonb
  ),
  (
    'route_overview',
    '/routes/:slug',
    'Engineering Route Canvas & Overview',
    'Learning & Routes',
    'Back link label, tab names, map header caption, summary section titles, and guest gate prompt.',
    true,
    '{
      "fallbackDefaultSlug": "backend",
      "backToLearnLabel": "Back to Learn",
      "learningPathTabLabel": "Learning Path",
      "projectsTabLabel": "Projects",
      "mapHeadingFallback": "Exploration Map",
      "mapHintText": "Drag to explore · Scroll or pinch to zoom · Click any beacon",
      "whatYouBuildHeading": "What you''ll build",
      "coursesHeading": "Courses in this route",
      "defenseLifecycleHeading": "Project defense lifecycle",
      "guestDialogTitle": "Sign in to unlock server execution and chapters",
      "guestDialogBody": "Chapter 1 opens right away without an account. Sign in to run server tests, unlock remaining chapters, and save project stages."
    }'::jsonb
  ),
  (
    'chapter_experience',
    '/chapter/:id & /course/:id/chapters',
    'Chapter Lesson, Sticky Bar & Syllabus',
    'Learning & Routes',
    'Chapter start CTA, workspace tab names, paywall/unlock copy, Forge Folio drawer labels, and syllabus headings.',
    true,
    '{
      "roadmapLabel": "Learn roadmap",
      "folioLabel": "Forge Folio",
      "mockTestLabel": "Mock test",
      "startJourneyLabel": "Start Your Journey",
      "coverListHeading": "What you''ll cover",
      "unlockCourseTitle": "Unlock the Full Course",
      "workspaceTabs": {
        "instructions": "Instructions",
        "contract": "Contract",
        "hints": "Hints",
        "tutorial": "Tutorial"
      },
      "folioProBannerTitle": "Forge Folio is set to Pro",
      "folioProBannerBody": "Your platform administrator enabled Pro-only access for Pattern Cards, Chapter Notes, Highlights, and PDF export."
    }'::jsonb
  ),
  (
    'build_challenges',
    '/projects & /projects/:slug',
    'Build Challenges & Workspace IDE',
    'Projects & Workspace',
    'Catalog headings, supported language metadata, how-it-works guides, and project workspace labels.',
    true,
    '{
      "pageTitle": "Build challenges",
      "pageDescription": "Build real engineering systems from scratch with automated stage checks and failure simulation.",
      "searchPlaceholder": "Search projects (e.g. Payments, CLI, Shell)...",
      "languages": ["typescript", "javascript", "python", "go", "rust", "java"],
      "difficulties": ["easy", "medium", "hard"],
      "betaFreeLabel": "Free in beta",
      "version1Banner": "This is Version 1. Next we will try to break it.",
      "defaultSafetyDisclaimer": "Simulation sandbox · No real money · No real UPI · No bank integrations",
      "breakUpsellNote": "Unlock advanced Break Rounds with a Pro plan to test crash recovery and high-volume pagination under load.",
      "solutionUnlockNote": "After 3 failed Submit attempts, the reference solution unlocks so you can compare approaches."
    }'::jsonb
  ),
  (
    'practice_and_tests',
    '/topics, /test-series & /mock-test',
    'Practice, Mock Tests & CBT Assessments',
    'Practice & Assessments',
    'Practice topics heading, difficulty labels, mock test instructions, and CBT legends.',
    true,
    '{
      "practiceTitle": "Practice",
      "practiceDescription": "Sharpen problem-solving speed across curated topics and interview patterns.",
      "mockTestTitle": "Mock Test",
      "mockTestIntro": "A timed test pulling questions from chapters you''ve covered in this course. Your score and review are saved to Forge Folio.",
      "testSeriesTitle": "Test Series",
      "testSeriesDescription": "Full-length placement and aptitude assessments modeled on real hiring exams."
    }'::jsonb
  ),
  (
    'careers_and_community',
    '/jobs, /apprenticeship, /community, /resume, /profile & /certificates',
    'Jobs, Apprenticeships, Resume, Profile & Certificates',
    'Career, Pricing & Campus',
    'Headers, tab names, apprenticeship benefit cards, community empty state, certificate verification copy.',
    true,
    '{
      "jobsTitle": "Jobs & Internships",
      "jobsDescription": "Curated engineering roles where verified projects speak louder than resume buzzwords.",
      "apprenticeshipBenefits": [
        "Build production modules reviewed directly against real rubrics",
        "Defend your architecture under simulated concurrency and crash testing",
        "Earn verifiable project certificates and recruiter-ready evidence",
        "Track every completed stage inside your public portfolio"
      ],
      "communityTitle": "Community",
      "communityPrivateNote": "Only your college sees what''s here.",
      "resumeTitle": "Resume Studio",
      "profileTitle": "Developer Profile",
      "certificatesTitle": "Verified Certificates",
      "certificateAuthenticCopy": "This certificate was issued by Forge and verified from live completion records."
    }'::jsonb
  ),
  (
    'referrals',
    '/referrals',
    'Referrals & Rewards Page',
    'Career, Pricing & Campus',
    'Referral headline, how-it-works steps, and reward tiers using live system settings reward & withdrawal values.',
    true,
    '{
      "pageTitle": "Invite friends & earn rewards",
      "pageDescription": "Share your referral link with classmates. Rewards credit to your wallet once they verify their account.",
      "tiers": [
        { "name": "Bronze", "min": 0, "max": 4, "bonus": "Base reward" },
        { "name": "Silver", "min": 5, "max": 14, "bonus": "+15% tier bonus" },
        { "name": "Gold", "min": 15, "max": 29, "bonus": "+30% tier bonus" },
        { "name": "Platinum", "min": 30, "max": 999, "bonus": "+50% partner bonus" }
      ]
    }'::jsonb
  ),
  (
    'pricing_and_billing',
    '/pricing, /subscription & /billing/invoices',
    'Pricing, Plans, Subscription & GST Invoices',
    'Career, Pricing & Campus',
    'Pricing hero, FAQs, guarantee list, single-course note, and GST invoice seller details.',
    true,
    '{
      "heroTitle": "Simple pricing. Serious results.",
      "heroSubtitle": "Start free with Chapter 1 and Break Round 1. Upgrade anytime for full courses, advanced stress rounds, and mock tests.",
      "singleCourseHeading": "Only need one course?",
      "guarantees": [
        "Instant access to unlocked chapters and sandboxes",
        "No hidden auto-renewal traps",
        "GST-compliant receipts for every transaction"
      ],
      "faqs": [
        { "q": "What can I try before paying?", "a": "Chapter 1 of every course and Break Round 1 of active routes run free without a card." },
        { "q": "Can I cancel anytime?", "a": "Yes. Manage your billing status directly from Billing settings anytime." },
        { "q": "Do my code drafts stay saved?", "a": "Yes. All drafts and Forge Folio notes stay accessible on your account." }
      ],
      "subscriptionTitle": "Billing & Plan",
      "invoiceDisclaimer": "Computer-generated GST tax invoice issued by Forge Learning Haven."
    }'::jsonb
  ),
  (
    'ai_coach_and_onboarding',
    '/ai-coach & /onboarding',
    'AI Mentor & Onboarding Flow',
    'Career, Pricing & Campus',
    'AI Mentor title and upgrade copy plus dynamic onboarding tracks and weekly goal calculator parameters.',
    true,
    '{
      "mentorTitle": "AI Mentor",
      "mentorSubtitle": "Socratic debugging help grounded in your current lesson, contract, and test stderr.",
      "mentorUpgradeCopy": "Unlock higher daily mentor limits and deep architecture walkthroughs with Pro.",
      "onboardingTitle": "Customize your path",
      "careerTracks": [
        { "id": "backend", "label": "Backend Engineering", "description": "HTTP APIs, PostgreSQL transactions, concurrency & resilience" },
        { "id": "fullstack", "label": "Full-Stack Product", "description": "TypeScript APIs paired with modern reactive web interfaces" },
        { "id": "dsa_placement", "label": "Interview & DSA Prep", "description": "Pattern-based coding problems, mock tests, and timed rounds" }
      ]
    }'::jsonb
  ),
  (
    'campus_and_settings',
    '/college & /settings',
    'Campus Portal & Account Settings',
    'Career, Pricing & Campus',
    'College student onboarding empty states, score feedback bands, and Settings tab headings.',
    true,
    '{
      "collegeUnlinkedTitle": "Connect to your college workspace",
      "collegeUnlinkedSteps": [
        "Ask your placement cell or faculty coordinator for your college invite code",
        "Submit a join request with your institutional roll number",
        "Once approved, assigned courses, tests, and placement drives appear automatically"
      ],
      "scoreEncouragements": [
        { "minPct": 85, "label": "Strong performance — ready for proctored interviews." },
        { "minPct": 60, "label": "Solid baseline — review missed edge cases in detail." },
        { "minPct": 0, "label": "Keep practicing — revisit chapter walkthroughs and retry." }
      ],
      "settingsTitle": "Settings"
    }'::jsonb
  )
ON CONFLICT (page_key) DO NOTHING;
