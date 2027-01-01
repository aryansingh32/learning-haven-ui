/**
 * TypeScript Class-5 W3Schools + Boot.dev Multi-Lesson Course Generator (Smart Snack Shop & Sticker Club)
 */
import { writeCoursePackage } from './shared-builder.mjs';
import { TS_CH_1_TO_9, TS_BUILD_STAGES } from './typescript-parts-a.mjs';
import { TS_CH_10_TO_15, TS_PROBLEMS } from './typescript-parts-b.mjs';

const chapters = [...TS_CH_1_TO_9, ...TS_CH_10_TO_15];

const tsSpec = {
  lang: 'typescript',
  display_name: 'TypeScript (Smart Snack Shop)',
  course: {
    slug: 'typescript-type-systems-to-backend',
    title: 'TypeScript: Smart Labels to Rock-Solid Apps',
    subtitle: 'Catch typos before code runs with Class-5 analogies, instant compiler checks, and Smart Snack Shop challenges.',
    description:
      'Learn how sticky type labels, unions, interfaces, generics, and safe JSON boundaries make apps rock solid across 15 friendly chapters and 45 interactive lessons.',
    difficulty_level: 'beginner',
    estimated_hours: 18,
    is_premium: false,
    is_published: true,
    program_slug: 'typescript-payments-engine',
    theme: 'Smart Snack Shop & Sticker Club',
  },
  apprenticeship_program: {
    slug: 'typescript-payments-engine',
    title: 'Smart Snack Shop Helper in TypeScript',
    short_tagline: 'Build a typed sticker calculator, snack menu helper, generic leaderboard, wallet guard, and safe JSON receipt maker.',
    description: 'Five beginner-friendly TypeScript build stages progressing from literal unions to tested JSON boundary parsers.',
    difficulty_level: 'beginner',
    duration_days: 21,
    tech_stack: ['TypeScript', 'Strict Labels', 'Interfaces & Unions', 'Generics', 'Safe JSON'],
    what_you_build: 'A type-safe Snack Shop & Sticker Club helper.',
    what_you_learn: 'string/number/boolean labels, typed functions, unions, arrays, interfaces, optional ?:, unknown vs any, generics, and runtime validation.',
    product_contract: 'Strict tsc checks pass cleanly with zero unsafe type escapes.',
  },
  chapters,
  build_stages: TS_BUILD_STAGES,
  spellbook_cards: chapters.map((c, idx) => ({
    ...c.folio_card,
    chapter_number: c.chapter_number,
    language: 'typescript',
    order_index: (idx + 1) * 10,
  })),
  problems: TS_PROBLEMS,
};

export function buildTypeScript() {
  writeCoursePackage(tsSpec);
  return tsSpec;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  buildTypeScript();
}
