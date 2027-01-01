/**
 * Java Class-5 W3Schools + Boot.dev Multi-Lesson Course Generator (Sticker Bank & Scoreboard Workshop)
 */
import { writeCoursePackage } from './shared-builder.mjs';
import { JAVA_CH_1_TO_9, JAVA_BUILD_STAGES } from './java-parts-a.mjs';
import { JAVA_CH_10_TO_15, JAVA_PROBLEMS } from './java-parts-b.mjs';

const chapters = [...JAVA_CH_1_TO_9, ...JAVA_CH_10_TO_15];

const javaSpec = {
  lang: 'java',
  display_name: 'Java (Sticker Bank Workshop)',
  course: {
    slug: 'java-oop-jvm-engineering',
    title: 'Java: Classes, Collections & Sticker Bank Builder',
    subtitle: 'Master Java step by step with friendly Class-5 analogies, ArrayLists, HashMaps, Streams, and Sticker Bank stages.',
    description:
      'Build real Java skills from System.out.println and .equals() up through Classes, Interfaces, Records, Streams, and an Idempotent Sticker Bank across 15 chapters and 45 tested lessons.',
    difficulty_level: 'beginner',
    estimated_hours: 20,
    is_premium: false,
    is_published: true,
    program_slug: 'java-service-engine',
    theme: 'Sticker Bank & Scoreboard Workshop',
  },
  apprenticeship_program: {
    slug: 'java-service-engine',
    title: 'Java Workshop: Scoreboard & Sticker Bank',
    short_tagline: 'Build a workshop greeting gate, scoreboard counter, safe line parser, top-K selector, and idempotent Sticker Bank.',
    description: 'Five beginner-to-builder Java stages compiled and verified directly with javac & Java 21.',
    difficulty_level: 'beginner',
    duration_days: 28,
    tech_stack: ['Java 21', 'Typed Methods & .equals()', 'ArrayList & HashMap', 'Records & Streams', 'Sticker Bank'],
    what_you_build: 'A Java Scoreboard & Idempotent Sticker Bank engine.',
    what_you_learn: 'Main methods, String .equals(), loops, arrays, ArrayList, HashMap, classes, records, interfaces, exceptions, Streams, and safety guards.',
    product_contract: 'All Java classes compile cleanly under JDK 21 and keep helper invariants intact.',
  },
  chapters,
  build_stages: JAVA_BUILD_STAGES,
  spellbook_cards: chapters.map((c, idx) => ({
    ...c.folio_card,
    chapter_number: c.chapter_number,
    language: 'java',
    order_index: (idx + 1) * 10,
  })),
  problems: JAVA_PROBLEMS,
};

export function buildJava() {
  writeCoursePackage(javaSpec);
  return javaSpec;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  buildJava();
}
