/**
 * JavaScript Class-5 W3Schools + Boot.dev Multi-Lesson Course Generator (PixelDesk Arcade)
 */
import { writeCoursePackage } from './shared-builder.mjs';
import { JS_CH_1_TO_9, JS_BUILD_STAGES } from './javascript-parts-a.mjs';
import { JS_CH_10_TO_15, JS_PROBLEMS } from './javascript-parts-b.mjs';

const chapters = [...JS_CH_1_TO_9, ...JS_CH_10_TO_15];

const jsSpec = {
  lang: 'javascript',
  display_name: 'JavaScript (PixelDesk Arcade)',
  course: {
    slug: 'javascript-browser-and-async',
    title: 'JavaScript: First Lines to Interactive Mini Games',
    subtitle: 'Learn JavaScript with Class-5 stories, live runnable code cards, and instant PixelDesk coding challenges.',
    description:
      'Build PixelDesk Arcade games and mini helpers across 15 friendly chapters, 45 interactive lessons, 5 progressive build stages, and 20 coding puzzles.',
    difficulty_level: 'beginner',
    estimated_hours: 18,
    is_premium: false,
    is_published: true,
    program_slug: 'javascript-interactive-app',
    theme: 'PixelDesk Mini Game & Scoreboard',
  },
  apprenticeship_program: {
    slug: 'javascript-interactive-app',
    title: 'PixelDesk Mini Game & Scoreboard Builder',
    short_tagline: 'Build a PixelDesk greeting banner, coin scoreboard, loot pipeline, safe quiz checker, and complete mini quiz app.',
    description: 'Five step-by-step JavaScript stages starting from strict === gates and scoreboard counters up to a complete quiz engine.',
    difficulty_level: 'beginner',
    duration_days: 21,
    tech_stack: ['JavaScript', 'const & let', 'Arrays & .map/.filter', 'Objects & Classes', 'Quiz Engine'],
    what_you_build: 'A playful PixelDesk Scoreboard & Mini Quiz Game.',
    what_you_learn: 'console.log, strict ===, loops, functions, arrows, arrays, objects, pipelines, classes, try/catch, and async logic.',
    product_contract: 'Every helper works strictly without crashing on null or empty inputs.',
  },
  chapters,
  build_stages: JS_BUILD_STAGES,
  spellbook_cards: chapters.map((c, idx) => ({
    ...c.folio_card,
    chapter_number: c.chapter_number,
    language: 'javascript',
    order_index: (idx + 1) * 10,
  })),
  problems: JS_PROBLEMS,
};

export function buildJavaScript() {
  writeCoursePackage(jsSpec);
  return jsSpec;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  buildJavaScript();
}
