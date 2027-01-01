/**
 * Go Class-5 W3Schools + Boot.dev Multi-Lesson Course Generator (Mini Pokedex & Toy Tracker)
 */
import { writeCoursePackage } from './shared-builder.mjs';
import { GO_CH_1_TO_9, GO_BUILD_STAGES } from './go-parts-a.mjs';
import { GO_CH_10_TO_15, GO_PROBLEMS } from './go-parts-b.mjs';

const chapters = [...GO_CH_1_TO_9, ...GO_CH_10_TO_15];

const goSpec = {
  lang: 'go',
  display_name: 'Go (Mini Pokedex & Toy Tracker)',
  course: {
    slug: 'go-systems-and-concurrency',
    title: 'Go: Clean Syntax, Slices, Errors & Concurrency',
    subtitle:
      'Learn Go from package main and fmt.Println up through slices, structs, explicit errors, JSON, generics, and goroutines.',
    description:
      'Build real Go fluency with short Class-5 explanations, Gopher analogies, Oops checks, 45 tested challenge lessons, 5 Mini Pokedex build stages, and 20 coding drills.',
    difficulty_level: 'beginner',
    estimated_hours: 20,
    is_premium: false,
    is_published: true,
    program_slug: 'go-concurrent-pokedex-aggregator',
    theme: 'Gopher Mini Pokedex & Toy Tracker',
  },
  apprenticeship_program: {
    slug: 'go-concurrent-pokedex-aggregator',
    title: 'Go Workshop: Mini Pokedex & Toy Tracker',
    short_tagline:
      'Build a welcome greeter, streak tracker, toy counter, JSON decoder, and concurrent Pokedex summing pipeline.',
    description: 'Five beginner-to-builder Go stages compiled and tested directly with Go 1.24.',
    difficulty_level: 'beginner',
    duration_days: 28,
    tech_stack: ['Go 1.24', 'Slices & Maps', 'Structs & Interfaces', 'Explicit Errors & JSON', 'Goroutines & Channels'],
    what_you_build: 'A concurrent Go Mini Pokedex & Toy Tracker pipeline.',
    what_you_learn:
      'package main, short variables, single for loops, slices, maps, structs, methods, implicit interfaces, explicit error returns, JSON unmarshaling, generics, goroutines, and WaitGroups.',
    product_contract: 'All Go packages compile cleanly with zero unused imports and race-safe channel collection.',
  },
  chapters,
  build_stages: GO_BUILD_STAGES,
  spellbook_cards: chapters.map((c, idx) => ({
    ...c.folio_card,
    chapter_number: c.chapter_number,
    language: 'go',
    order_index: (idx + 1) * 10,
  })),
  problems: GO_PROBLEMS,
};

export function buildGo() {
  writeCoursePackage(goSpec);
  return goSpec;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  buildGo();
}
