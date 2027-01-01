/**
 * JavaScript Chapters 1–9 (Class-5 W3Schools + Boot.dev 3-lesson Challenges) + Build Stages 1–5
 * Theme: PixelDesk Mini Game & Scoreboard Builder
 */
import { buildClass5LessonDoc } from './shared-builder.mjs';

const L = (
  id,
  title,
  concept_tag,
  docSpec,
  {
    assignment,
    shortDocs,
    visualizer,
    tutorial,
    hints,
    starter,
    solution,
    evalSpec,
  }
) => ({
  id,
  title,
  concept_tag,
  doc_md: docSpec.ruleSummary,
  doc_blocks: buildClass5LessonDoc({ exampleLang: 'javascript', runnable: true, ...docSpec }),
  assignment_md: assignment,
  short_docs_md: shortDocs,
  visualizer,
  tutorial_md: tutorial,
  hints,
  starter_files: { 'index.js': starter },
  solution_files: { 'index.js': solution },
  evaluation: { language: 'javascript', entry_file: 'index.js', ...evalSpec },
});

export const JS_CH_1_TO_9 = [
  // CHAPTER 1
  {
    chapter_number: 1,
    title: 'Screen Notes & Math (console.log)',
    topic_tag: 'Console & Math',
    difficulty: 'BEGINNER',
    est_seconds: 900,
    story_hook:
      'Welcome to PixelDesk Arcade!\n\nYour pixel game screen is blank right now. Before jumping heroes move, we teach JavaScript to speak in the console (`console.log`) and add points fast!',
    lessons: [
      L('js-ch1-l1', 'Make PixelDesk Say Hello', 'console.log', {
        ruleHeading: 'Rule 1: `console.log("...")` prints words on screen',
        ruleSummary: 'Put words inside quotes inside `console.log()`. JavaScript runs top line to bottom line.',
        analogy: 'Think of `console.log()` like lighting up words on an arcade neon banner.',
        exampleTitle: 'Try running console.log',
        exampleCode: 'console.log("PixelDesk Online!");\nconsole.log("Press Start!");',
        exampleExpected: 'PixelDesk Online!\nPress Start!',
        walkthroughLines: ['Line 1 prints `PixelDesk Online!`.', 'Line 2 prints `Press Start!` cleanly below.'],
        oopsBody: 'Watch capital `L` in `console.log`! JavaScript cares about uppercase and lowercase letters.',
      }, {
        assignment: 'Make `index.js` print two lines:\n1. `PixelDesk Ready!`\n2. `Coins: 10`',
        shortDocs: '### Printing Rules\n- Use `console.log("text");`\n- Put quotes `"..."` around words\n- Spell `console` and `log` in lowercase',
        visualizer: {
          title: 'How JavaScript Runs Top-to-Bottom',
          frames: [
            { array: ['Line 1: Banner', 'Line 2: Coins'], highlight: [0], caption: 'Runs line 1 first.' },
            { array: ['PixelDesk Ready!', 'Coins: 10'], highlight: [1], caption: 'Runs line 2 right after.' },
          ],
        },
        hints: ['Keep quotes matching at start and end.', 'Write two `console.log(...)` lines.'],
        starter: '// Fix the broken quote and add line 2\nconsole.log("PixelDesk Ready!);\n',
        solution: 'console.log("PixelDesk Ready!");\nconsole.log("Coins: 10");\n',
        evalSpec: { mode: 'stdout', expected_stdout: 'PixelDesk Ready!\nCoins: 10' },
      }),
      L('js-ch1-l2', 'Real Math vs Quote Stickers', 'Numbers vs Strings', {
        ruleHeading: 'Rule 2: No quotes adds numbers; quotes keep text as-is',
        ruleSummary: '`25 + 15` calculates `40`, while `"25 + 15"` prints the literal symbols.',
        analogy: 'Counting real game tokens vs writing "25 + 15" on a paper sign.',
        exampleTitle: 'Calculate total score',
        exampleCode: 'console.log("25 + 15");\nconsole.log(25 + 15);',
        exampleExpected: '25 + 15\n40',
        walkthroughLines: ['Line 1 keeps `"25 + 15"`.', 'Line 2 adds numbers -> `40`.'],
        oopsBody: 'Wait! In JavaScript `"5" + 2` glues text into `"52"` instead of adding `7`! Never wrap numbers in quotes when doing math.',
      }, {
        assignment: 'Print `12 * 4` on line 1 and `100 - 35` on line 2 (using math, not quotes!).',
        hints: ['Use `console.log(12 * 4);`.', 'Use `console.log(100 - 35);`.'],
        starter: 'console.log("12 * 4");\nconsole.log(0);\n',
        solution: 'console.log(12 * 4);\nconsole.log(100 - 35);\n',
        evalSpec: { mode: 'stdout', expected_stdout: '48\n65' },
      }),
      L('js-ch1-l3', 'Join Words With Commas Safely', 'Labels & Values', {
        ruleHeading: 'Rule 3: `console.log("Score:", 10 + 5)` joins labels cleanly',
        ruleSummary: 'Separate a word label and math with a comma `,` inside `console.log()`.',
        analogy: 'Setting two scoreboard cards side by side with a neat gap.',
        exampleTitle: 'Show bonus score',
        exampleCode: 'console.log("Stars:", 3 * 5);',
        exampleExpected: 'Stars: 15',
        walkthroughLines: ['`"Stars:"` prints first, then `15`.'],
        oopsBody: 'Using `+` without space creates `"Stars:15"` mashed together — commas keep a clean space!',
      }, {
        assignment: 'Print `Score:` followed by `30 + 20`, then `Level:` followed by `2 * 3`.',
        hints: ['Write `console.log("Score:", 30 + 20);`.', 'Write `console.log("Level:", 2 * 3);`.'],
        starter: 'console.log("Score:", 0);\nconsole.log("Level:", 0);\n',
        solution: 'console.log("Score:", 30 + 20);\nconsole.log("Level:", 2 * 3);\n',
        evalSpec: { mode: 'stdout', expected_stdout: 'Score: 50\nLevel: 6' },
      }),
    ],
    quiz_questions: [
      { question: 'What prints from `console.log("5 + 5")`?', options: ['10', '5 + 5', '55', 'Error'], correctAnswer: '5 + 5', explanation: 'Quotes treat everything inside as plain text characters.' },
      { question: 'What does `"5" + 2` become in JavaScript?', options: ['7', '"52"', 'Error', '3'], correctAnswer: '"52"', explanation: 'Adding a string and a number glues them into text `"52"`.' },
      { question: 'How do you correctly spell JS print?', options: ['Console.Log()', 'console.log()', 'print()', 'log.console()'], correctAnswer: 'console.log()', explanation: 'Lowercase `console.log()` is JavaScript’s screen printer.' },
    ],
    connection_map: 'PixelDesk can print scores and compute math! Next chapter locks in `const` & `let` coin jars!',
    recall_questions: ['Why does `"5" + 2` give `"52"`?', 'When should you NOT use quotes around numbers?'],
    identity_affirmation: 'You spoke JavaScript’s first command and caught tricky text-plus-number bugs!',
    celebration_message: 'PixelDesk Console Online!',
    folio_card: { slug: 'js-c1-console', title: 'console.log & Clean Math', category: 'Basics', summary_md: 'Print lines via `console.log()`, avoid quotes around numbers, and watch out for `"5" + 2` gluing.', code_snippet: 'console.log("Coins:", 15 + 5);' },
  },

  // CHAPTER 2
  {
    chapter_number: 2,
    title: 'Locked vs Open Boxes (const & let)',
    topic_tag: 'const & let',
    difficulty: 'BEGINNER',
    est_seconds: 960,
    story_hook:
      'Your player name stays `"Sam"` all game, so nobody should accidentally erase it!\n\nMeanwhile your `coins` score changes every level.\n\nJavaScript uses **`const`** for locked jars and **`let`** for jars you update later!',
    lessons: [
      L('js-ch2-l1', 'Lock Values With const', 'const vs let', {
        ruleHeading: 'Rule 1: Use `const` by default; use `let` ONLY when a jar needs changing',
        ruleSummary: '`const hero = "Sam";` stops accidental overwrites. `let score = 0;` lets you add points later.',
        analogy: 'Name tag stitched onto your backpack (`const`) vs coin pocket you open all day (`let`).',
        exampleTitle: 'Player card with const & let',
        exampleCode: 'const pet = "Pixel";\nlet coins = 10;\ncoins = coins + 5;\nconsole.log(pet, coins);',
        exampleExpected: 'Pixel 15',
        walkthroughLines: ['`const pet` stays locked as `"Pixel"`.', '`let coins` grows from `10` to `15`.'],
        oopsBody: 'Re-assigning a `const` variable causes **TypeError: Assignment to constant variable** — switch that one jar to `let`!',
      }, {
        assignment: 'Use `const club = "PixelDesk"` and `let points = 20`. Add `15` to `points`, then print `club` and `points`.',
        shortDocs: '### `const` vs `let`\n- `const x = 5` -> cannot reassign\n- `let y = 5; y += 3` -> can update freely',
        visualizer: {
          title: 'Locked Box vs Swappable Box',
          frames: [
            { array: ['const club = "PixelDesk"', 'let points = 20'], highlight: [0], caption: 'const club is sealed shut.' },
            { array: ['const club = "PixelDesk"', 'let points = 35'], swapped: [1], caption: 'let points opens cleanly to become 35!' },
          ],
        },
        hints: ['Change `const points = 20` to `let points = 20`.', 'Update with `points += 15;` and `console.log(club, points);`.'],
        starter: 'const club = "PixelDesk";\nconst points = 20;\npoints = points + 15;\nconsole.log(club, points);\n',
        solution: 'const club = "PixelDesk";\nlet points = 20;\npoints = points + 15;\nconsole.log(club, points);\n',
        evalSpec: { mode: 'stdout', expected_stdout: 'PixelDesk 35' },
      }),
      L('js-ch2-l2', 'Template Strings With Backticks ``', 'Template Literals', {
        ruleHeading: 'Rule 2: Backticks `` `${var}` `` drop boxes cleanly into sentences',
        ruleSummary: 'Use the backtick key (next to `1` on keyboard) instead of quotes when putting `${name}` inside words.',
        analogy: 'Fill-in-the-blank stickers where `${coins}` automatically snaps in the live number.',
        exampleTitle: 'Banner greeting card',
        exampleCode: 'const name = "Zoe";\nconst lvl = 3;\nconsole.log(`Hi ${name}, level ${lvl}!`);',
        exampleExpected: 'Hi Zoe, level 3!',
        walkthroughLines: ['Backticks wrap the sentence.', '`${name}` becomes `Zoe`, `${lvl}` becomes `3`.'],
        oopsBody: 'Remember: backticks `` ` `` (top-left under Esc), NOT single quotes `\'`!',
      }, {
        assignment: 'Create `const hero = "Leo"` and `let stars = 12`. Print `Leo won 12 stars!` using backticks.',
        hints: ['Use `` `${hero} won ${stars} stars!` `` inside `console.log`.'],
        starter: 'const hero = "Leo";\nlet stars = 12;\nconsole.log("hero won stars!");\n',
        solution: 'const hero = "Leo";\nlet stars = 12;\nconsole.log(`${hero} won ${stars} stars!`);\n',
        evalSpec: { mode: 'stdout', expected_stdout: 'Leo won 12 stars!' },
      }),
      L('js-ch2-l3', 'Know typeof Checks', 'Data Types', {
        ruleHeading: 'Rule 3: `typeof x` tells you whether `x` is text, number, or true/false',
        ruleSummary: 'JavaScript uses `string`, `number`, `boolean` (`true`/`false`), and `undefined`.',
        analogy: 'Peeking at a jar label sticker to see if coins (`number`) or words (`string`) sit inside.',
        exampleTitle: 'Check box types',
        exampleCode: 'console.log(typeof "Hi", typeof 42, typeof true);',
        exampleExpected: 'string number boolean',
        walkthroughLines: ['`"Hi"` -> `string`', '`42` -> `number`', '`true` -> `boolean`'],
        oopsBody: 'In JS booleans are lowercase `true` and `false` (not Capitalized like Python!).',
      }, {
        assignment: 'Write `turnToScore(val)`: if `typeof val === "number"`, return `val`, else convert with `Number(val) || 0`.',
        hints: ['Use `if (typeof val === "number") return val;`.', 'Convert with `const n = Number(val); return Number.isNaN(n) ? 0 : n;`.'],
        starter: 'function turnToScore(val) {\n  return 0;\n}\n',
        solution: 'function turnToScore(val) {\n  if (typeof val === "number") return val;\n  const n = Number(val);\n  return Number.isNaN(n) ? 0 : n;\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'turnToScore',
          run_cases: [
            { name: 'num', sent: 'turnToScore(25)', expected: '25', args: [25] },
            { name: 'str_num', sent: 'turnToScore("40")', expected: '40', args: ['40'] },
          ],
          submit_cases: [
            { name: 'bad', sent: 'turnToScore("abc")', expected: '0', args: ['abc'] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'Which keyword should you pick for values that change later (`score += 5`)?', options: ['const', 'let', 'fixed', 'varonly'], correctAnswer: 'let', explanation: '`let` lets a variable update; `const` prevents reassignment.' },
      { question: 'Which quotes let `${name}` insert a variable cleanly?', options: ['Double quotes ""', 'Single quotes \'\'', 'Backticks ``', 'Parentheses ()'], correctAnswer: 'Backticks ``', explanation: 'Template literals use backticks `` `Hi ${name}` ``.' },
      { question: 'In JavaScript, booleans are written as:', options: ['True / False', 'true / false', 'TRUE / FALSE', 'yes / no'], correctAnswer: 'true / false', explanation: 'JavaScript booleans are all lowercase: `true` and `false`.' },
    ],
    connection_map: 'You locked down `const`/`let` jars! Next chapter opens Choice Gates (`if/else` & strict `===`) + Stage 1!',
    recall_questions: ['Why prefer `const` unless reassignment is needed?', 'Which symbols wrap template strings?'],
    identity_affirmation: 'You handle variables, backticks, and type checks cleanly in JavaScript!',
    celebration_message: 'const, let & Template Strings Unlocked!',
    folio_card: { slug: 'js-c2-const-let', title: 'const, let & Backtick Strings', category: 'Basics', summary_md: 'Default to `const`, switch to `let` only when reassigning, and format with `` `${name}` ``.', code_snippet: 'let coins = 10;\nconsole.log(`Coins: ${coins}`);' },
  },

  // CHAPTER 3 (BUILD STAGE 1!)
  {
    chapter_number: 3,
    title: 'Choice Gates & Strict ===',
    topic_tag: 'If-Else & ===',
    difficulty: 'BEGINNER',
    est_seconds: 1080,
    project_stage_number: 1,
    story_hook:
      'In JavaScript, two equals `==` tries guessing `"5" == 5` as `true` — sneaky trap!\n\nSo smart JS builders ALWAYS use **three equals `===`** for exact checks.\n\nLet us build crystal-clear `if / else if / else` gates AND Stage 1 of PixelDesk!',
    lessons: [
      L('js-ch3-l1', 'Always Prefer Strict ===', '=== vs ==', {
        ruleHeading: 'Rule 1: `===` checks BOTH value and type without weird guesses',
        ruleSummary: '`5 === 5` is `true`, and `"5" === 5` is `false` cleanly.',
        analogy: 'Comparing a 5-coin token vs a sticker reading `"5"` — three equals refuses to mix them up!',
        exampleTitle: 'Strict check demo',
        exampleCode: 'console.log(5 === 5);\nconsole.log("5" === 5);',
        exampleExpected: 'true\nfalse',
        walkthroughLines: ['Exact number match is `true`.', 'Text `"5"` vs number `5` is `false`.'],
        oopsBody: 'Avoid loose `==` in JS (`"" == 0` is confusingly `true`!). Stick to `===` and `!==`.',
      }, {
        assignment: 'Finish `exactBadge(level)`: return `"Boss"` if `level === 10`, otherwise `"Player"`.',
        shortDocs: '### JavaScript Decision Rules\n- Always use `===` and `!==`\n- Wrap condition in parentheses: `if (x === 10) { ... }`',
        hints: ['Check `if (level === 10) return "Boss";`.', 'Return `"Player"` otherwise.'],
        starter: 'function exactBadge(level) {\n  return "Player";\n}\n',
        solution: 'function exactBadge(level) {\n  if (level === 10) return "Boss";\n  return "Player";\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'exactBadge',
          run_cases: [
            { name: 'ten', sent: 'exactBadge(10)', expected: 'Boss', args: [10] },
            { name: 'five', sent: 'exactBadge(5)', expected: 'Player', args: [5] },
          ],
          submit_cases: [
            { name: 'str_ten', sent: 'exactBadge("10")', expected: 'Player', args: ['10'] },
          ],
        },
      }),
      L('js-ch3-l2', 'Grade Tiers With else if', 'else if', {
        ruleHeading: 'Rule 2: Put `{ ... }` braces neatly around multi-choice gates',
        ruleSummary: 'Check highest rank first with `if (...) { ... } else if (...) { ... } else { ... }`.',
        analogy: 'Trophy stand: Gold `>= 90`, Silver `>= 60`, Participation `else`.',
        exampleTitle: 'Prize ranker',
        exampleCode: 'function trophy(pts) {\n  if (pts >= 90) return "Gold";\n  if (pts >= 60) return "Silver";\n  return "Bronze";\n}\nconsole.log(trophy(75));',
        exampleExpected: 'Silver',
        walkthroughLines: ['Early `return` keeps each branch super flat and readable!'],
        oopsBody: 'Parentheses around `(pts >= 90)` are REQUIRED in JS `if` statements!',
      }, {
        assignment: 'Finish `busFare(age)`: under 6 -> `0`, under 15 -> `10`, everyone else -> `25`.',
        hints: ['`if (age < 6) return 0;`', '`if (age < 15) return 10;`', '`return 25;`'],
        starter: 'function busFare(age) {\n  return 0;\n}\n',
        solution: 'function busFare(age) {\n  if (age < 6) return 0;\n  if (age < 15) return 10;\n  return 25;\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'busFare',
          run_cases: [
            { name: 'kid', sent: 'busFare(5)', expected: '0', args: [5] },
            { name: 'student', sent: 'busFare(11)', expected: '10', args: [11] },
          ],
          submit_cases: [
            { name: 'adult', sent: 'busFare(18)', expected: '25', args: [18] },
          ],
        },
      }),
      L('js-ch3-l3', 'Combine Logic With && and ||', 'Logical Operators', {
        ruleHeading: 'Rule 3: `&&` means AND; `||` means OR; `!` flips boolean',
        ruleSummary: 'JS uses `&&` and `||` instead of English words `and` / `or`.',
        analogy: 'Double-lock treasure chest needs Key 1 `&&` Key 2!',
        exampleTitle: 'Level unlock gate',
        exampleCode: 'const hasPass = true;\nconst coins = 25;\nconsole.log(hasPass && coins >= 20);',
        exampleExpected: 'true',
        walkthroughLines: ['Both `hasPass` and `coins >= 20` pass -> `true`.'],
        oopsBody: 'Watch `&` vs `&&`: ALWAYS double them (`&&` and `||`) for true/false checks!',
      }, {
        assignment: 'Finish `canEnterArcade(hasToken, banned)`: return `true` ONLY when `hasToken === true` AND `!banned`.',
        hints: ['Use `return Boolean(hasToken) && !banned;`.'],
        starter: 'function canEnterArcade(hasToken, banned) {\n  return false;\n}\n',
        solution: 'function canEnterArcade(hasToken, banned) {\n  return Boolean(hasToken) && !banned;\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'canEnterArcade',
          run_cases: [
            { name: 'ok', sent: 'canEnterArcade(true, false)', expected: 'true', args: [true, false] },
            { name: 'banned', sent: 'canEnterArcade(true, true)', expected: 'false', args: [true, true] },
          ],
          submit_cases: [
            { name: 'no_token', sent: 'canEnterArcade(false, false)', expected: 'false', args: [false, false] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'Why should JS learners always use `===` instead of `==`?', options: ['`===` is faster AND checks type without hidden guessing', '`==` fails on numbers', '`===` skips strings', 'No reason'], correctAnswer: '`===` is faster AND checks type without hidden guessing', explanation: '`5 === "5"` stays cleanly `false`, preventing sneak bugs.' },
      { question: 'How do you write AND in a JavaScript `if` condition?', options: ['and', '&', '&&', 'AND'], correctAnswer: '&&', explanation: 'JS uses `&&` for AND, `||` for OR, and `!` for NOT.' },
      { question: 'What does `!false` equal?', options: ['false', 'true', '0', 'undefined'], correctAnswer: 'true', explanation: '`!` flips false to true and true to false.' },
    ],
    connection_map: 'Decision gates and strict `===` unlocked Build Milestone 1! Next we repeat tasks fast with JS Loops!',
    recall_questions: ['What is the difference between `===` and `==`?', 'How do you write AND / OR in JavaScript?'],
    identity_affirmation: 'You write strict, clean JS conditionals and cleared Build Milestone 1!',
    celebration_message: 'Conditionals + Build Milestone 1 Complete!',
    folio_card: { slug: 'js-c3-strict-if', title: 'Strict === & Logical Gates', category: 'Control Flow', summary_md: 'Always use `===`, `!==`, `&&`, `||`, `!`, and early returns for clean readable checks.', code_snippet: 'if (coins >= 20 && !banned) return true;' },
  },

  // CHAPTER 4
  {
    chapter_number: 4,
    title: 'Looping Steps (for & while)',
    topic_tag: 'Loops',
    difficulty: 'BEGINNER',
    est_seconds: 960,
    story_hook:
      'Time to animate 10 firework bursts or count up a bonus trail without repeating code 10 times!\n\nJavaScript gives us clean `for (let i = 1; i <= n; i++)` and `while` loops.',
    lessons: [
      L('js-ch4-l1', 'Classic for (start; keepGoing; step)', 'For Loop', {
        ruleHeading: 'Rule 1: `for (let i = 1; i <= n; i++)` has 3 clear parts',
        ruleSummary: 'Start (`let i = 1`), rule (`i <= n`), step (`i++` adds 1 each turn).',
        analogy: 'Start at step 1, stop after step `n`, climb 1 stair every turn!',
        exampleTitle: 'Count waves 1 to 3',
        exampleCode: 'for (let i = 1; i <= 3; i++) {\n  console.log(`Wave ${i}`);\n}',
        exampleExpected: 'Wave 1\nWave 2\nWave 3',
        walkthroughLines: ['Runs for `i = 1`, `2`, `3`.', 'Stops when `i` hits `4`.'],
        oopsBody: 'Use `let i = 1` inside `for`, NEVER `const i = 1` because `i` needs to increase every turn!',
      }, {
        assignment: 'Print `1`, `2`, `3`, `4` (one per line) using a `for` loop.',
        hints: ['Write `for (let i = 1; i <= 4; i++) { console.log(i); }`.'],
        starter: 'for (let i = 1; i <= 2; i++) {\n  console.log(i);\n}\n',
        solution: 'for (let i = 1; i <= 4; i++) {\n  console.log(i);\n}\n',
        evalSpec: { mode: 'stdout', expected_stdout: '1\n2\n3\n4' },
      }),
      L('js-ch4-l2', 'Add Into Total Outside Loop', 'Accumulator', {
        ruleHeading: 'Rule 2: Keep `let total = 0;` BEFORE the loop',
        ruleSummary: 'Collect scores from every loop turn into `total`, then `return total` at the end.',
        analogy: 'Adding points into one scoreboard counter across every round.',
        exampleTitle: 'Sum 1..n',
        exampleCode: 'function sumTo(n) {\n  let total = 0;\n  for (let i = 1; i <= n; i++) total += i;\n  return total;\n}\nconsole.log(sumTo(5));',
        exampleExpected: '15',
        walkthroughLines: ['`total` accumulates `1+2+3+4+5`.'],
        oopsBody: 'Check `<=` vs `<`: `i < n` stops BEFORE `n`, while `i <= n` includes `n`!',
      }, {
        assignment: 'Finish `sumOddCoins(n)`: sum ONLY odd numbers from `1` up to `n` inclusive.',
        hints: ['Check `if (i % 2 !== 0) total += i;`.'],
        starter: 'function sumOddCoins(n) {\n  let total = 0;\n  return total;\n}\n',
        solution: 'function sumOddCoins(n) {\n  let total = 0;\n  for (let i = 1; i <= n; i++) {\n    if (i % 2 !== 0) total += i;\n  }\n  return total;\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'sumOddCoins',
          run_cases: [
            { name: 'five', sent: 'sumOddCoins(5)', expected: '9', args: [5] },
            { name: 'four', sent: 'sumOddCoins(4)', expected: '4', args: [4] },
          ],
          submit_cases: [
            { name: 'zero', sent: 'sumOddCoins(0)', expected: '0', args: [0] },
          ],
        },
      }),
      L('js-ch4-l3', 'Loop Until Done With while', 'While Loop', {
        ruleHeading: 'Rule 3: `while (keepGoing)` repeats until the rule turns false',
        ruleSummary: 'Always change the tested variable inside `while` so it eventually finishes cleanly.',
        analogy: 'Bouncing a ball until its bounce height drops below 2 inches.',
        exampleTitle: 'Count doubles',
        exampleCode: 'function doublesNeeded(goal) {\n  let x = 1, steps = 0;\n  while (x < goal) { x *= 2; steps++; }\n  return steps;\n}\nconsole.log(doublesNeeded(10));',
        exampleExpected: '4',
        walkthroughLines: ['`1 -> 2 -> 4 -> 8 -> 16` takes 4 doubles!'],
        oopsBody: 'Watch for zero or `<= 1` inputs where `while (x < goal)` finishes cleanly in 0 turns.',
      }, {
        assignment: 'Finish `countStepsToTarget(start, step, target)`: start at `start`, add `step` while `cur < target`, return turn count.',
        hints: ['If `step <= 0` return `0`.', 'Track `let cur = start, turns = 0;` and loop `while (cur < target)`.'],
        starter: 'function countStepsToTarget(start, step, target) {\n  return 0;\n}\n',
        solution: 'function countStepsToTarget(start, step, target) {\n  if (step <= 0) return 0;\n  let cur = start, turns = 0;\n  while (cur < target) {\n    cur += step;\n    turns++;\n  }\n  return turns;\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'countStepsToTarget',
          run_cases: [
            { name: 'reach', sent: 'countStepsToTarget(0, 5, 16)', expected: '4', args: [0, 5, 16] },
          ],
          submit_cases: [
            { name: 'already', sent: 'countStepsToTarget(20, 5, 10)', expected: '0', args: [20, 5, 10] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'Why must the counter in `for (let i = 0; ...)` use `let`, not `const`?', options: ['Because `i++` updates `i` on every turn', 'Because `for` bans numbers', 'No difference', '`const` runs backwards'], correctAnswer: 'Because `i++` updates `i` on every turn', explanation: '`i++` changes `i`, which fails on `const`.' },
      { question: 'Which checks if `n` is odd safely for positive numbers?', options: ['n % 2 !== 0', 'n / 2 === 1', 'n === 1', 'n * 2'], correctAnswer: 'n % 2 !== 0', explanation: 'Odd numbers leave a non-zero remainder when divided by 2.' },
      { question: 'What stops a `while` loop from spinning forever?', options: ['At least one line inside moves toward making the condition false', 'Putting a semicolon', 'Adding console.log', 'Using const'], correctAnswer: 'At least one line inside moves toward making the condition false', explanation: 'Without updating the variable inside `while`, the test remains true forever.' },
    ],
    connection_map: 'Next chapter turns repeated actions into neat Functions and `=>` Arrow Shortcuts!',
    recall_questions: ['What are the 3 sections inside `for (...)`?', 'When use `for` vs `while`?'],
    identity_affirmation: 'You control `for` and `while` loops cleanly in JavaScript!',
    celebration_message: 'JS Loops Mastered!',
    folio_card: { slug: 'js-c4-loops', title: 'JS For & While Loops', category: 'Loops', summary_md: 'Count steps with `for (let i = 0; i < n; i++)` and loop until conditions finish with `while`.', code_snippet: 'let total = 0;\nfor (let i = 1; i <= n; i++) total += i;' },
  },

  // CHAPTER 5
  {
    chapter_number: 5,
    title: 'Helper Machines & Arrow Shortcuts',
    topic_tag: 'Functions & =>',
    difficulty: 'BEGINNER',
    est_seconds: 960,
    story_hook:
      'In JavaScript you can build helper machines TWO clean ways:\n\n`function jump() { ... }` OR short `=>` **arrow functions** like `(x) => x * 2`!\n\nLet us master both plus default inputs so every PixelDesk mini-game stays tidy.',
    lessons: [
      L('js-ch5-l1', 'Normal Function & Default Inputs', 'Functions', {
        ruleHeading: 'Rule 1: `function name(a, b = 10) { return a + b; }` sets friendly defaults',
        ruleSummary: 'Inside `{ ... }`, `return` hands back your calculated answer immediately.',
        analogy: 'A snack button that returns your snack to the tray (`return`), instead of just flashing a screen message (`console.log`).',
        exampleTitle: 'Bonus score helper',
        exampleCode: 'function addBonus(pts, bonus = 10) {\n  return pts + bonus;\n}\nconsole.log(addBonus(5), addBonus(5, 20));',
        exampleExpected: '15 25',
        walkthroughLines: ['Uses `bonus = 10` when skipped.', 'Uses `20` when given!'],
        oopsBody: 'If a function forgets `return`, JavaScript hands back `undefined`!',
      }, {
        assignment: 'Finish `ticketCost(qty, price = 15)`: return total cost `qty * price` (or `0` if `qty <= 0`).',
        hints: ['Guard `if (qty <= 0) return 0;`.', 'Use default `price = 15`.'],
        starter: 'function ticketCost(qty, price = 0) {\n  return 0;\n}\n',
        solution: 'function ticketCost(qty, price = 15) {\n  if (qty <= 0) return 0;\n  return qty * price;\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'ticketCost',
          run_cases: [
            { name: 'default_price', sent: 'ticketCost(3)', expected: '45', args: [3] },
            { name: 'custom', sent: 'ticketCost(3, 10)', expected: '30', args: [3, 10] },
          ],
          submit_cases: [
            { name: 'neg', sent: 'ticketCost(-2)', expected: '0', args: [-2] },
          ],
        },
      }),
      L('js-ch5-l2', 'Short Arrow Functions =>', 'Arrow Functions', {
        ruleHeading: 'Rule 2: `const double = (n) => n * 2;` is a crisp 1-line helper',
        ruleSummary: 'When an arrow function has NO `{ }` braces, it automatically returns the expression on the right!',
        analogy: 'An express conveyor chute: drop `n` in the left, `n * 2` pops out the right automatically.',
        exampleTitle: 'Arrow triple helper',
        exampleCode: 'const triple = (n) => n * 3;\nconsole.log(triple(4));',
        exampleExpected: '12',
        walkthroughLines: ['No `{ }` needed for 1-line return!'],
        oopsBody: 'If you DO put `{ ... }` curly braces around an arrow function, you MUST write `return` explicitly — `{ n * 3 }` without `return` returns `undefined`!',
      }, {
        assignment: 'Write `const makeGreeting = (name) => ...` returning `"Hello <name>!"`.',
        hints: ['Use backticks `` `Hello ${name}!` `` cleanly.'],
        starter: 'const makeGreeting = (name) => "";\n',
        solution: 'const makeGreeting = (name) => `Hello ${name}!`;\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'makeGreeting',
          run_cases: [
            { name: 'pip', sent: 'makeGreeting("Pip")', expected: 'Hello Pip!', args: ['Pip'] },
          ],
          submit_cases: [
            { name: 'maya', sent: 'makeGreeting("Maya")', expected: 'Hello Maya!', args: ['Maya'] },
          ],
        },
      }),
      L('js-ch5-l3', 'Compose Small Functions Together', 'Composition', {
        ruleHeading: 'Rule 3: Pass one helper’s answer straight into another',
        ruleSummary: 'Small single-job functions stay super easy to read, test, and reuse.',
        analogy: 'Step 1 cleans the fruit; Step 2 makes juice — each machine does one job great!',
        exampleTitle: 'Chain 2 helpers',
        exampleCode: 'const applyTip = (bill) => bill + 5;\nconst totalBill = (price, qty) => applyTip(price * qty);\nconsole.log(totalBill(10, 2));',
        exampleExpected: '25',
        walkthroughLines: ['Computes `10 * 2 = 20`, hands `20` to `applyTip` -> `25`!'],
        oopsBody: 'Watch helper arguments order when calling helper B from inside helper A.',
      }, {
        assignment: 'Finish `finalPoints(wins, losses)`: give `10` per win, subtract `3` per loss, never return less than `0`.',
        hints: ['Compute `raw = wins * 10 - losses * 3`.', 'Return `Math.max(0, raw)`.'],
        starter: 'function finalPoints(wins, losses) {\n  return 0;\n}\n',
        solution: 'function finalPoints(wins, losses) {\n  return Math.max(0, wins * 10 - losses * 3);\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'finalPoints',
          run_cases: [
            { name: 'win_more', sent: 'finalPoints(3, 2)', expected: '24', args: [3, 2] },
          ],
          submit_cases: [
            { name: 'floor_zero', sent: 'finalPoints(1, 10)', expected: '0', args: [1, 10] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'What does `const f = (x) => { x * 2 }` return when called as `f(5)`?', options: ['10', 'undefined (because `{}` requires explicit `return`)', '5', 'Error'], correctAnswer: 'undefined (because `{}` requires explicit `return`)', explanation: 'Implicit return ONLY happens when you omit `{}`: `(x) => x * 2`.' },
      { question: 'How do you make a default parameter in JS?', options: ['function hi(name="Friend")', 'function hi(default name)', 'let name="Friend"', 'Impossible'], correctAnswer: 'function hi(name="Friend")', explanation: 'Put `= defaultVal` right in the parameter list.' },
      { question: 'What prevents a score helper from going negative?', options: ['Math.max(0, score)', 'Math.min(0, score)', 'parseInt(score)', 'console.log(0)'], correctAnswer: 'Math.max(0, score)', explanation: '`Math.max(0, x)` picks 0 whenever `x` drops below zero.' },
    ],
    connection_map: 'Functions ready! Next chapter opens **Array Backpacks** AND unlocks Build Milestone 2 (PixelDesk Scoreboard)!',
    recall_questions: ['When does an arrow function need explicit `return`?', 'What does a missing `return` hand back?'],
    identity_affirmation: 'You write classic and arrow JS functions like a pro!',
    celebration_message: 'JS Functions & Arrows Mastered!',
    folio_card: { slug: 'js-c5-functions', title: 'Functions & => Arrows', category: 'Functions', summary_md: 'Use `function f(a, b = 1)` or concise `const f = (x) => x * 2` without braces.', code_snippet: 'const clamp = (n) => Math.max(0, n);' },
  },

  // CHAPTER 6 (BUILD STAGE 2!)
  {
    chapter_number: 6,
    title: 'Array Backpacks ([ ])',
    topic_tag: 'Arrays',
    difficulty: 'BEGINNER',
    est_seconds: 1080,
    project_stage_number: 2,
    story_hook:
      'Every PixelDesk round drops rewards into a player backpack: `["coin", "gem", "potion"]`!\n\nIn JavaScript, ordered backpacks are **Arrays** — let us explore `.length`, `.push()`, `[...copy]`, and Stage 2!',
    lessons: [
      L('js-ch6-l1', 'Grab Items & Check .length', 'Arrays Basics', {
        ruleHeading: 'Rule 1: `arr[0]` is first; `arr[arr.length - 1]` is last',
        ruleSummary: 'Unlike Python, `arr[-1]` does NOT grab the end in JS! Use `arr[arr.length - 1]` (or `arr.at(-1)`).',
        analogy: 'Lockers starting at #0: to open the very last locker, look at `#total - 1`.',
        exampleTitle: 'Read first and last item',
        exampleCode: 'const bag = ["gem", "map", "star"];\nconsole.log(bag[0], bag.at(-1), bag.length);',
        exampleExpected: 'gem star 3',
        walkthroughLines: ['`bag[0]` is `"gem"`.', '`bag.at(-1)` cleanly steps to `"star"`.'],
        oopsBody: '`bag[-1]` returns `undefined` in JavaScript! Always use `bag[bag.length - 1]` or `bag.at(-1)`.',
      }, {
        assignment: 'Finish `edgeSum(nums)`: return `0` if empty, otherwise return `nums[0] + nums[nums.length - 1]`.',
        hints: ['Check `if (!nums.length) return 0;`.', 'Add `nums[0] + nums[nums.length - 1]`.'],
        starter: 'function edgeSum(nums) {\n  return 0;\n}\n',
        solution: 'function edgeSum(nums) {\n  if (nums.length === 0) return 0;\n  return nums[0] + nums[nums.length - 1];\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'edgeSum',
          run_cases: [
            { name: 'three', sent: 'edgeSum([4, 9, 6])', expected: '10', args: [[4, 9, 6]] },
          ],
          submit_cases: [
            { name: 'empty', sent: 'edgeSum([])', expected: '0', args: [[]] },
          ],
        },
      }),
      L('js-ch6-l2', 'Walk Arrays Cleanly With for..of', 'for..of Loops', {
        ruleHeading: 'Rule 2: `for (const x of arr)` hands you every item safely',
        ruleSummary: 'No messy `i` index math needed when you just want each item in turn!',
        analogy: 'Pulling each marble out of your pouch one by one.',
        exampleTitle: 'Sum points in array',
        exampleCode: 'const scores = [5, 10, 15];\nlet total = 0;\nfor (const s of scores) total += s;\nconsole.log(total);',
        exampleExpected: '30',
        walkthroughLines: ['Visits `5`, `10`, `15` cleanly.'],
        oopsBody: 'Use `for..of` for Arrays, NOT `for..in` (`for..in` gives index strings like `"0"`!).',
      }, {
        assignment: 'Finish `countWinners(scores, passMark)`: return how many scores in `scores` are `>= passMark`.',
        hints: ['Use `let c = 0;` and `for (const s of scores)`.', 'Increment when `s >= passMark`.'],
        starter: 'function countWinners(scores, passMark) {\n  return 0;\n}\n',
        solution: 'function countWinners(scores, passMark) {\n  let c = 0;\n  for (const s of scores) if (s >= passMark) c++;\n  return c;\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'countWinners',
          run_cases: [
            { name: 'mix', sent: 'countWinners([40, 80, 95, 50], 60)', expected: '2', args: [[40, 80, 95, 50], 60] },
          ],
          submit_cases: [
            { name: 'empty', sent: 'countWinners([], 50)', expected: '0', args: [[], 50] },
          ],
        },
      }),
      L('js-ch6-l3', 'Copy Safely With [...spread]', 'Spread Copy', {
        ruleHeading: 'Rule 3: `[...arr, newItem]` clones and appends without mutating original',
        ruleSummary: 'Spread `...arr` copies every item into a brand-new array cleanly!',
        analogy: 'Spreading your old card deck onto a new mat and placing one fresh card beside it.',
        exampleTitle: 'Safe copy & append',
        exampleCode: 'const orig = [1, 2];\nconst next = [...orig, 3];\nconsole.log(orig, next);',
        exampleExpected: '[ 1, 2 ] [ 1, 2, 3 ]',
        walkthroughLines: ['`orig` stays `[1, 2]`.', '`next` is a new `[1, 2, 3]`.'],
        oopsBody: 'Even `[...arr]` on `const arr` works smoothly — `const` protects the variable label, not from making a new spread copy!',
      }, {
        assignment: 'Finish `withExtraCoin(bag, extra)`: return a new copy of `bag` with `extra` appended at the end ONLY if `extra > 0`.',
        hints: ['Return `extra > 0 ? [...bag, extra] : [...bag]`.'],
        starter: 'function withExtraCoin(bag, extra) {\n  return [...bag];\n}\n',
        solution: 'function withExtraCoin(bag, extra) {\n  return extra > 0 ? [...bag, extra] : [...bag];\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'withExtraCoin',
          run_cases: [
            { name: 'add', sent: 'withExtraCoin([5, 10], 20)', expected: '[5, 10, 20]', args: [[5, 10], 20] },
            { name: 'skip', sent: 'withExtraCoin([5, 10], 0)', expected: '[5, 10]', args: [[5, 10], 0] },
          ],
          submit_cases: [
            { name: 'empty', sent: 'withExtraCoin([], 7)', expected: '[7]', args: [[], 7] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'What does `[10, 20, 30][-1]` return in JavaScript?', options: ['30', 'undefined', '10', 'Error'], correctAnswer: 'undefined', explanation: 'JavaScript does not use negative `[-1]` bracket indexing — use `arr.at(-1)` or `arr[arr.length - 1]`.' },
      { question: 'Which loop walks array VALUES cleanly?', options: ['for (const x of arr)', 'for (const x in arr)', 'while (arr)', 'loop (arr)'], correctAnswer: 'for (const x of arr)', explanation: '`for..of` loops directly over array elements.' },
      { question: 'What does `[...a, 99]` create?', options: ['Modifies `a` in place', 'A brand-new array copy containing items of `a` plus `99`', 'A string', 'Error'], correctAnswer: 'A brand-new array copy containing items of `a` plus `99`', explanation: 'Array spread `[...a]` makes a shallow clone safely.' },
    ],
    connection_map: 'Arrays unlocked Build Milestone 2! Next chapter polishes **Strings** cleanly before Objects.',
    recall_questions: ['How do you clone an array cleanly in JS?', 'Why prefer `for..of` over `for..in` on arrays?'],
    identity_affirmation: 'You handle JS Arrays and immutability like a pro + cleared Build Stage 2!',
    celebration_message: 'JS Arrays + Build Milestone 2 Unlocked!',
    folio_card: { slug: 'js-c6-arrays', title: 'JS Arrays, .at(-1) & [...Spread]', category: 'Collections', summary_md: 'Read end with `arr.at(-1)`, loop items via `for (const x of arr)`, and copy cleanly using `[...arr]`.', code_snippet: 'const next = [...items, "star"];' },
  },

  // CHAPTER 7
  {
    chapter_number: 7,
    title: 'Word Polish (Strings)',
    topic_tag: 'Strings',
    difficulty: 'BEGINNER',
    est_seconds: 900,
    story_hook:
      'Kids typed messy nicknames like `"  pIxEl  "` with caps all over the place!\n\nJavaScript string methods (`.trim()`, `.toLowerCase()`, `.includes()`, `.split()`) clean words in one line.',
    lessons: [
      L('js-ch7-l1', 'Trim Spaces & Check .includes()', 'trim & includes', {
        ruleHeading: 'Rule 1: `.trim().toLowerCase()` cleans spaces and letter case',
        ruleSummary: 'Use `.includes("sub")` to ask if a word sits inside another sentence (`true` or `false`).',
        analogy: 'Trimming messy edges off a sticker and checking what picture is printed on it!',
        exampleTitle: 'Clean and search word',
        exampleCode: 'const txt = "  Pixel Quest  ";\nconst clean = txt.trim().toLowerCase();\nconsole.log(clean, clean.includes("quest"));',
        exampleExpected: 'pixel quest true',
        walkthroughLines: ['`.trim()` drops edge spaces.', '`.includes("quest")` returns `true`.'],
        oopsBody: 'Watch camelCase: `.toLowerCase()` and `.toUpperCase()` have capital `L`/`U` and `C`!',
      }, {
        assignment: 'Finish `hasWord(text, target)`: return `true` if cleaned lowercase `text` contains lowercase trimmed `target`.',
        hints: ['Convert both with `.trim().toLowerCase()` and use `.includes(...)`.'],
        starter: 'function hasWord(text, target) {\n  return false;\n}\n',
        solution: 'function hasWord(text, target) {\n  return String(text).toLowerCase().includes(String(target).trim().toLowerCase());\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'hasWord',
          run_cases: [
            { name: 'match', sent: 'hasWord("Pixel Arcade!", "  ARCADE ")', expected: 'true', args: ['Pixel Arcade!', '  ARCADE '] },
            { name: 'miss', sent: 'hasWord("Pixel Arcade", "pizza")', expected: 'false', args: ['Pixel Arcade', 'pizza'] },
          ],
          submit_cases: [
            { name: 'empty_txt', sent: 'hasWord("", "hi")', expected: 'false', args: ['', 'hi'] },
          ],
        },
      }),
      L('js-ch7-l2', 'Split Strings & Join Lists', 'split & join', {
        ruleHeading: 'Rule 2: `.split(",")` cuts a string into an array; `.join("-")` glues it back',
        ruleSummary: 'Notice `"a  b".split(" ")` keeps blank `""` unless you split with `/\\s+/` or filter empty strings!',
        analogy: 'Cutting a beaded necklace on each comma and restringing beads with dashes.',
        exampleTitle: 'Make friendly URL slug',
        exampleCode: 'const title = "  Robo Pet  ";\nconst slug = title.trim().toLowerCase().split(/\\s+/).join("-");\nconsole.log(slug);',
        exampleExpected: 'robo-pet',
        walkthroughLines: ['Trim edges, lowercase, split whitespace, join with `-`!'],
        oopsBody: 'Remember `.trim()` BEFORE `.split(/\\s+/)` so leading/trailing spaces do not add `""` items!',
      }, {
        assignment: 'Finish `countTags(csvText)`: given comma-separated tags like `"fire, water, , earth"`, return how many NON-EMPTY trimmed tags exist.',
        hints: ['Split on `,`, trim each item, keep `t.length > 0`, return length!'],
        starter: 'function countTags(csvText) {\n  return 0;\n}\n',
        solution: 'function countTags(csvText) {\n  if (!csvText || !csvText.trim()) return 0;\n  return csvText.split(",").map((s) => s.trim()).filter(Boolean).length;\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'countTags',
          run_cases: [
            { name: 'clean_tags', sent: 'countTags("fire, water, , earth")', expected: '3', args: ['fire, water, , earth'] },
          ],
          submit_cases: [
            { name: 'empty', sent: 'countTags("   ")', expected: '0', args: ['   '] },
          ],
        },
      }),
      L('js-ch7-l3', 'Slice Portions Safely With .slice()', 'slice()', {
        ruleHeading: 'Rule 3: `str.slice(0, 4)` returns characters `0..3` without altering `str`',
        ruleSummary: 'Unlike Python, JS uses `.slice(start, end)` instead of `[start:end]`!',
        analogy: 'Peeking at the first 3 letters of a name tag as an abbreviation.',
        exampleTitle: 'Make short badge',
        exampleCode: 'console.log("PixelDesk".slice(0, 5));',
        exampleExpected: 'Pixel',
        walkthroughLines: ['Takes index `0..4`.'],
        oopsBody: 'Always `.trim()` strings before taking `.slice(0, 3)` so hidden leading spaces are not counted as letters!',
      }, {
        assignment: 'Finish `initialCode(word)`: trim whitespace, uppercase everything, and return the first 3 characters.',
        hints: ['Write `return word.trim().toUpperCase().slice(0, 3);`.'],
        starter: 'function initialCode(word) {\n  return "";\n}\n',
        solution: 'function initialCode(word) {\n  return String(word).trim().toUpperCase().slice(0, 3);\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'initialCode',
          run_cases: [
            { name: 'pixel', sent: 'initialCode("  pixel ")', expected: 'PIX', args: ['  pixel '] },
          ],
          submit_cases: [
            { name: 'short', sent: 'initialCode("go")', expected: 'GO', args: ['go'] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'How do you lowercase a string `s` in JavaScript?', options: ['s.lower()', 's.toLowerCase()', 's.downcase()', 'lower(s)'], correctAnswer: 's.toLowerCase()', explanation: 'JS strings use camelCase `toLowerCase()`.' },
      { question: 'What removes spaces on BOTH ends of `"  hi  "`?', options: ['trim()', 'strip()', 'cut()', 'clean()'], correctAnswer: 'trim()', explanation: '`.trim()` removes leading and trailing whitespace.' },
      { question: 'What does `"Pixel".slice(0, 2)` return?', options: ['"Pi"', '"Pix"', '"ix"', '"el"'], correctAnswer: '"Pi"', explanation: '`.slice(0, 2)` takes characters at index 0 and 1.' },
    ],
    connection_map: 'Words clean up smoothly! Next chapter packs name-tag properties together into **Objects**!',
    recall_questions: ['How does JS check if a word exists inside text?', 'Why call `.trim()` before `.slice()`?'],
    identity_affirmation: 'You slice, trim, split, and search strings cleanly in JavaScript!',
    celebration_message: 'JS Strings Mastered!',
    folio_card: { slug: 'js-c7-strings', title: 'JS String Cleanup & Slice', category: 'Strings', summary_md: 'Clean strings using `.trim().toLowerCase()`, search with `.includes()`, cut with `.slice(0, 3)`, and `.split()`.', code_snippet: '"  Hi  ".trim().toLowerCase().slice(0, 2);' },
  },

  // CHAPTER 8
  {
    chapter_number: 8,
    title: 'Player Cards With Objects ({ })',
    topic_tag: 'Objects',
    difficulty: 'BEGINNER',
    est_seconds: 960,
    story_hook:
      'A player needs a name, HP points, AND level badge together in one neat card!\n\nIn JavaScript, curly braces `{ name: "Pixel", hp: 100 }` build an **Object** with named labels.',
    lessons: [
      L('js-ch8-l1', 'Create & Read Objects With Dot Syntax', 'Objects Basics', {
        ruleHeading: 'Rule 1: `const card = { name: "Pip", hp: 20 };` groups named fields',
        ruleSummary: 'Read `card.name` with a dot, or `card[dynamicKey] ?? 0` when the key is stored inside a variable!',
        analogy: 'A trading card where `Name:` says `"Pip"` and `HP:` says `20`.',
        exampleTitle: 'Read hero stats',
        exampleCode: 'const hero = { name: "Kai", level: 4 };\nconsole.log(hero.name, hero.level);',
        exampleExpected: 'Kai 4',
        walkthroughLines: ['Reads fields clearly with `.name` and `.level`.'],
        oopsBody: 'If a key is inside a variable (`const k = "level"`), use `hero[k]`, NOT `hero.k`!',
      }, {
        assignment: 'Finish `getItemCost(prices, item)`: read `prices[item]` cleanly and return `0` if that item does not exist (`undefined`).',
        hints: ['Check `if (!prices || !(item in prices)) return 0;` or `return prices[item] ?? 0;`.'],
        starter: 'function getItemCost(prices, item) {\n  return 0;\n}\n',
        solution: 'function getItemCost(prices, item) {\n  return prices?.[item] ?? 0;\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'getItemCost',
          run_cases: [
            { name: 'found', sent: 'getItemCost({ potion: 15, map: 5 }, "potion")', expected: '15', args: [{ potion: 15, map: 5 }, 'potion'] },
            { name: 'missing', sent: 'getItemCost({ potion: 15 }, "crown")', expected: '0', args: [{ potion: 15 }, 'crown'] },
          ],
          submit_cases: [
            { name: 'zero_price', sent: 'getItemCost({ freebie: 0 }, "freebie")', expected: '0', args: [{ freebie: 0 }, 'freebie'] },
          ],
        },
      }),
      L('js-ch8-l2', 'Destructure Fields in 1 Line', 'Destructuring', {
        ruleHeading: 'Rule 2: `const { name, hp } = hero;` unpacks object fields into clean variables',
        ruleSummary: 'Pull out just the labels you want right at the top of your function.',
        analogy: 'Grabbing only the snack and juice from a lunchbox in one reach.',
        exampleTitle: 'Unpack card labels',
        exampleCode: 'const card = { pet: "Pip", stars: 9 };\nconst { pet, stars } = card;\nconsole.log(`${pet}: ${stars}`);',
        exampleExpected: 'Pip: 9',
        walkthroughLines: ['Names inside `{ }` match the object property keys.'],
        oopsBody: 'Remember `const { name } = obj ?? {}` if `obj` might ever be missing!',
      }, {
        assignment: 'Finish `formatHeroCard(hero)`: read `name` and `score` (default score `0`) and return `"<name> (<score>)"`.',
        hints: ['Destructure `const { name, score = 0 } = hero;`.', 'Return `` `${name} (${score})` ``.'],
        starter: 'function formatHeroCard(hero) {\n  return "";\n}\n',
        solution: 'function formatHeroCard(hero) {\n  const { name, score = 0 } = hero || {};\n  return `${name} (${score})`;\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'formatHeroCard',
          run_cases: [
            { name: 'full', sent: 'formatHeroCard({ name: "Pip", score: 40 })', expected: 'Pip (40)', args: [{ name: 'Pip', score: 40 }] },
          ],
          submit_cases: [
            { name: 'default_score', sent: 'formatHeroCard({ name: "Sam" })', expected: 'Sam (0)', args: [{ name: 'Sam' }] },
          ],
        },
      }),
      L('js-ch8-l3', 'Count Frequency Into an Object Map', 'Counting Map', {
        ruleHeading: 'Rule 3: `counts[x] = (counts[x] ?? 0) + 1` tallies anything in 1 loop',
        ruleSummary: 'Start `const counts = {};`. Every item adds `1` onto `(counts[x] ?? 0)`.',
        analogy: 'Marking tally ticks on your clipboard under each item name.',
        exampleTitle: 'Tally loot drops',
        exampleCode: 'const loot = ["coin", "gem", "coin"];\nconst counts = {};\nfor (const item of loot) counts[item] = (counts[item] ?? 0) + 1;\nconsole.log(counts.coin, counts.gem);',
        exampleExpected: '2 1',
        walkthroughLines: ['Uses `?? 0` so first item starts at `0 + 1 = 1`.'],
        oopsBody: 'Use `?? 0` or `Object.create(null)` instead of `counts[item]++` blindly so first counts do not start at `NaN`!',
      }, {
        assignment: 'Finish `countOccurrences(items, target)`: tally items into a counts object and return `counts[target] ?? 0`.',
        hints: ['Loop `items` with `(counts[x] ?? 0) + 1`.', 'Return `counts[target] ?? 0`.'],
        starter: 'function countOccurrences(items, target) {\n  return 0;\n}\n',
        solution: 'function countOccurrences(items, target) {\n  const counts = Object.create(null);\n  for (const x of items) counts[x] = (counts[x] ?? 0) + 1;\n  return counts[target] ?? 0;\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'countOccurrences',
          run_cases: [
            { name: 'hit', sent: 'countOccurrences(["a", "b", "a"], "a")', expected: '2', args: [['a', 'b', 'a'], 'a'] },
            { name: 'miss', sent: 'countOccurrences(["a"], "z")', expected: '0', args: [['a'], 'z'] },
          ],
          submit_cases: [
            { name: 'proto_safe', sent: 'countOccurrences(["constructor"], "toString")', expected: '0', args: [['constructor'], 'toString'] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'If `const key = "hp"`, how do you read property `hp` from `pet`?', options: ['pet.key', 'pet[key]', 'pet->key', 'pet::key'], correctAnswer: 'pet[key]', explanation: 'Brackets `[key]` evaluate the variable; `.key` looks up literal `"key"`.' },
      { question: 'What does `const { a, b = 5 } = { a: 2 }` set `b` to?', options: ['undefined', '5', '2', 'Error'], correctAnswer: '5', explanation: 'Missing destructured fields fall back cleanly to their `= default` value.' },
      { question: 'What does `(counts[x] ?? 0) + 1` safely do for a brand-new item?', options: ['Throws error', 'Starts cleanly at 0 + 1 = 1', 'Sets NaN', 'Erases the array'], correctAnswer: 'Starts cleanly at 0 + 1 = 1', explanation: '`?? 0` turns `undefined` into `0` before adding 1.' },
    ],
    connection_map: 'Objects store structured player data neatly! Next chapter unlocks **Array Superpowers (`.map`, `.filter`, `.reduce`)** + Build Stage 3!',
    recall_questions: ['When do you use `obj[key]` instead of `obj.key`?', 'How do you clone and update an object `{ ...obj, score: 10 }`?'],
    identity_affirmation: 'You build, read, destructure, and tally JS Objects cleanly!',
    celebration_message: 'JS Objects Mastered!',
    folio_card: { slug: 'js-c8-objects', title: 'JS Objects & Destructuring', category: 'Collections', summary_md: 'Group keys via `{ k: v }`, read dynamically with `obj[key] ?? 0`, and destructure `{ name } = obj`.', code_snippet: 'counts[k] = (counts[k] ?? 0) + 1;' },
  },

  // CHAPTER 9 (BUILD STAGE 3!)
  {
    chapter_number: 9,
    title: 'Array Superpowers (.map, .filter, .reduce)',
    topic_tag: 'Array Methods',
    difficulty: 'BEGINNER',
    est_seconds: 1080,
    project_stage_number: 3,
    story_hook:
      'Instead of writing manual `for` loops every single time, JavaScript arrays have built-in superpowers:\n- `.filter()` keeps winners\n- `.map()` changes every item\n- `.reduce()` adds everything into one result!\n\nLet us wield all 3 + build PixelDesk Stage 3!',
    lessons: [
      L('js-ch9-l1', 'Filter Only Passing Items (.filter)', 'Array.filter', {
        ruleHeading: 'Rule 1: `arr.filter((x) => rule)` keeps items where rule is true',
        ruleSummary: '`.filter()` NEVER mutates the original array — it returns a fresh filtered array.',
        analogy: 'Letting only players with `score >= 10` walk through the VIP door.',
        exampleTitle: 'Keep big scores',
        exampleCode: 'const nums = [3, 12, 8, 25];\nconsole.log(nums.filter((n) => n >= 10));',
        exampleExpected: '[ 12, 25 ]',
        walkthroughLines: ['`3` & `8` skipped.', '`12` & `25` kept cleanly!'],
        oopsBody: 'Return a true/false check inside `.filter(...)`, NOT the modified value itself!',
      }, {
        assignment: 'Finish `keepPassingScores(scores, minPass)`: use `.filter` to return only scores `>= minPass`.',
        hints: ['Write `return scores.filter((s) => s >= minPass);`.'],
        starter: 'function keepPassingScores(scores, minPass) {\n  return [];\n}\n',
        solution: 'function keepPassingScores(scores, minPass) {\n  return scores.filter((s) => s >= minPass);\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'keepPassingScores',
          run_cases: [
            { name: 'some', sent: 'keepPassingScores([20, 60, 45, 90], 50)', expected: '[60, 90]', args: [[20, 60, 45, 90], 50] },
          ],
          submit_cases: [
            { name: 'none', sent: 'keepPassingScores([10, 20], 50)', expected: '[]', args: [[10, 20], 50] },
          ],
        },
      }),
      L('js-ch9-l2', 'Transform Every Item (.map)', 'Array.map', {
        ruleHeading: 'Rule 2: `arr.map((x) => newValue)` turns each item into something new',
        ruleSummary: 'The returned array ALWAYS has the exact same length as the input array.',
        analogy: 'Handing every kid at the party one bonus hat — 5 kids in -> 5 kids in hats out!',
        exampleTitle: 'Boost scores with .map',
        exampleCode: 'const scores = [10, 20];\nconsole.log(scores.map((s) => s + 5));',
        exampleExpected: '[ 15, 25 ]',
        walkthroughLines: ['Transforms `10 -> 15` and `20 -> 25` cleanly.'],
        oopsBody: 'Chain `.filter()` then `.map()` neatly: `items.filter(...).map(...)`!',
      }, {
        assignment: 'Finish `doublePassing(nums)`: keep numbers `> 0`, then double each with `.map`.',
        hints: ['Chain `nums.filter((n) => n > 0).map((n) => n * 2)`.'],
        starter: 'function doublePassing(nums) {\n  return [];\n}\n',
        solution: 'function doublePassing(nums) {\n  return nums.filter((n) => n > 0).map((n) => n * 2);\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'doublePassing',
          run_cases: [
            { name: 'chain', sent: 'doublePassing([-3, 0, 4, 5])', expected: '[8, 10]', args: [[-3, 0, 4, 5]] },
          ],
          submit_cases: [
            { name: 'empty', sent: 'doublePassing([])', expected: '[]', args: [[]] },
          ],
        },
      }),
      L('js-ch9-l3', 'Roll Everything Up (.reduce)', 'Array.reduce', {
        ruleHeading: 'Rule 3: `arr.reduce((sum, x) => sum + x, 0)` combines an array into 1 value',
        ruleSummary: '`0` at the end is your starting basket; each turn adds `x` into `sum`.',
        analogy: 'Adding up every receipt into one final grand total number.',
        exampleTitle: 'Sum cart totals',
        exampleCode: 'const cart = [{ price: 5 }, { price: 12 }];\nconst total = cart.reduce((acc, item) => acc + item.price, 0);\nconsole.log(total);',
        exampleExpected: '17',
        walkthroughLines: ['Starts `acc = 0`.', 'Adds `5`, then `12` -> `17`!'],
        oopsBody: 'Always pass the starting `0` as the second argument to `.reduce((acc, x) => ..., 0)` so empty arrays `[]` return `0` safely instead of crashing!',
      }, {
        assignment: 'Finish `totalLootValue(loot)`: given objects `[{ value: 5 }, { value: 15 }]`, return total `value` using `.reduce`.',
        hints: ['Write `return loot.reduce((sum, item) => sum + (item.value || 0), 0);`.'],
        starter: 'function totalLootValue(loot) {\n  return 0;\n}\n',
        solution: 'function totalLootValue(loot) {\n  return loot.reduce((sum, item) => sum + (item.value || 0), 0);\n}\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'totalLootValue',
          run_cases: [
            { name: 'sum', sent: 'totalLootValue([{ value: 5 }, { value: 15 }])', expected: '20', args: [[{ value: 5 }, { value: 15 }]] },
          ],
          submit_cases: [
            { name: 'empty', sent: 'totalLootValue([])', expected: '0', args: [[]] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'Which method keeps only array items that pass a check?', options: ['.map()', '.filter()', '.push()', '.join()'], correctAnswer: '.filter()', explanation: '`.filter(fn)` returns a new array containing elements where `fn` returned true.' },
      { question: 'Why pass `, 0` at the end of `.reduce((acc, x) => acc + x, 0)`?', options: ['To give a safe starting total (even if array is empty)', 'To limit to 0 loops', 'To divide by 0', 'No reason'], correctAnswer: 'To give a safe starting total (even if array is empty)', explanation: 'An initial value guarantees `.reduce` works smoothly on empty arrays `[]`.' },
      { question: 'Does `.map()` change the original array?', options: ['Yes', 'No, it returns a brand-new array', 'It deletes it', 'Only numbers'], correctAnswer: 'No, it returns a brand-new array', explanation: 'Both `.map` and `.filter` leave the original array untouched.' },
    ],
    connection_map: 'You mastered `.filter`, `.map`, `.reduce` + cleared Build Milestone 3! Next chapter unlocks Scope & Closures.',
    recall_questions: ['Difference between `.map()` and `.filter()`?', 'Why always supply an initial value to `.reduce()`?'],
    identity_affirmation: 'You write clean functional pipelines without mutating input arrays!',
    celebration_message: 'Array Pipelines + Build Milestone 3 Complete!',
    folio_card: { slug: 'js-c9-pipelines', title: 'filter, map & reduce Pipelines', category: 'Arrays', summary_md: 'Keep matches with `.filter`, transform via `.map`, and fold totals with `.reduce(..., 0)`.', code_snippet: 'nums.filter((x) => x > 0).reduce((s, x) => s + x, 0);' },
  },
];

export const JS_BUILD_STAGES = [
  {
    stage_number: 1,
    title: 'PixelDesk Banner & Gatekeeper',
    difficulty: 'easy',
    instructions: 'Implement `greetPlayer(name)` returning `"Welcome <name> to PixelDesk!"`, and `canStartGame(coins, paused)` returning `true` ONLY when `coins >= 1 && !paused`.',
    code_example: 'greetPlayer("Sam") // -> "Welcome Sam to PixelDesk!"',
    hints: ['Use backticks `` `Welcome ${name} to PixelDesk!` ``.', 'Use strict check `coins >= 1 && !paused`.'],
    test_command: 'stage_1',
    docker_test_image: 'forge-sandbox-node-ts:v1',
    timeout_seconds: 30,
    expected_exit_code: 0,
    estimated_minutes: 10,
    starter_files: {
      'index.js': 'function greetPlayer(name) {\n  return "";\n}\nfunction canStartGame(coins, paused) {\n  return false;\n}\n',
    },
    solution_files: {
      'index.js': 'function greetPlayer(name) {\n  return `Welcome ${name} to PixelDesk!`;\n}\nfunction canStartGame(coins, paused) {\n  return coins >= 1 && !paused;\n}\n',
    },
    evaluation: {
      mode: 'function_tests',
      language: 'javascript',
      entry_file: 'index.js',
      run_cases: [
        { name: 'greet', sent: 'greetPlayer("Sam")', expected: 'Welcome Sam to PixelDesk!', call_expr: 'greetPlayer("Sam")' },
        { name: 'ok', sent: 'canStartGame(3, false)', expected: 'true', call_expr: 'canStartGame(3, false)' },
      ],
      submit_cases: [
        { name: 'paused', sent: 'canStartGame(10, true)', expected: 'false', call_expr: 'canStartGame(10, true)' },
      ],
    },
  },
  {
    stage_number: 2,
    title: 'PixelDesk Scoreboard Counter',
    difficulty: 'easy',
    instructions: 'Finish `scoreboardSum(scores, bonus = 0)`: add up all non-negative scores in `scores`, plus `bonus`.',
    code_example: 'scoreboardSum([10, -5, 20], 5) // -> 35',
    hints: ['Filter `>= 0` first or check inside loop.', 'Remember default `bonus = 0`.'],
    test_command: 'stage_2',
    docker_test_image: 'forge-sandbox-node-ts:v1',
    timeout_seconds: 30,
    expected_exit_code: 0,
    estimated_minutes: 12,
    starter_files: {
      'index.js': 'function scoreboardSum(scores, bonus = 0) {\n  return 0;\n}\n',
    },
    solution_files: {
      'index.js': 'function scoreboardSum(scores, bonus = 0) {\n  let t = bonus;\n  for (const s of scores) if (s > 0) t += s;\n  return t;\n}\n',
    },
    evaluation: {
      mode: 'function_tests',
      language: 'javascript',
      entry_file: 'index.js',
      fn_name: 'scoreboardSum',
      run_cases: [
        { name: 'with_bonus', sent: 'scoreboardSum([10, -2, 20], 5)', expected: '35', args: [[10, -2, 20], 5] },
      ],
      submit_cases: [
        { name: 'empty', sent: 'scoreboardSum([])', expected: '0', args: [[]] },
      ],
    },
  },
  {
    stage_number: 3,
    title: 'Loot Pipeline & Reward Summary',
    difficulty: 'easy',
    instructions: 'Implement `activeLootTotal(items)`: given objects `[{ name, value, rare }]`, keep only `rare === true` items and sum their `value` cleanly.',
    code_example: 'activeLootTotal([{ value: 10, rare: true }, { value: 5, rare: false }]) // -> 10',
    hints: ['Chain `.filter((x) => x.rare === true)` and `.reduce((s, x) => s + x.value, 0)`.'],
    test_command: 'stage_3',
    docker_test_image: 'forge-sandbox-node-ts:v1',
    timeout_seconds: 30,
    expected_exit_code: 0,
    estimated_minutes: 15,
    starter_files: {
      'index.js': 'function activeLootTotal(items) {\n  return 0;\n}\n',
    },
    solution_files: {
      'index.js': 'function activeLootTotal(items) {\n  return items.filter((x) => x.rare === true).reduce((s, x) => s + (x.value || 0), 0);\n}\n',
    },
    evaluation: {
      mode: 'function_tests',
      language: 'javascript',
      entry_file: 'index.js',
      fn_name: 'activeLootTotal',
      run_cases: [
        { name: 'rare_only', sent: 'activeLootTotal([{ value: 10, rare: true }, { value: 5, rare: false }])', expected: '10', args: [[{ value: 10, rare: true }, { value: 5, rare: false }]] },
      ],
      submit_cases: [
        { name: 'empty', sent: 'activeLootTotal([])', expected: '0', args: [[]] },
      ],
    },
  },
  {
    stage_number: 4,
    title: 'Safe Quiz Validator With Hero Class',
    difficulty: 'medium',
    instructions: 'Build `gradeAnswer(correct, given)` returning `true` when both trimmed/lowercased strings match (`false` otherwise, never throwing on `null`). Also finish `HeroCard(name, coins)` `.addCoins(n)` returning updated balance.',
    code_example: 'gradeAnswer("Blue", "  blue ") // -> true',
    hints: ['Convert null/undefined to empty string safely before `.trim()`.'],
    test_command: 'stage_4',
    docker_test_image: 'forge-sandbox-node-ts:v1',
    timeout_seconds: 30,
    expected_exit_code: 0,
    estimated_minutes: 15,
    starter_files: {
      'index.js': 'function gradeAnswer(correct, given) {\n  return false;\n}\nclass HeroCard {\n  constructor(name, coins = 0) { this.name = name; this.coins = coins; }\n  addCoins(n) { return this.coins; }\n}\n',
    },
    solution_files: {
      'index.js': 'function gradeAnswer(correct, given) {\n  if (correct == null || given == null) return false;\n  return String(correct).trim().toLowerCase() === String(given).trim().toLowerCase();\n}\nclass HeroCard {\n  constructor(name, coins = 0) { this.name = name; this.coins = coins; }\n  addCoins(n) { if (n > 0) this.coins += n; return this.coins; }\n}\n',
    },
    evaluation: {
      mode: 'function_tests',
      language: 'javascript',
      entry_file: 'index.js',
      run_cases: [
        { name: 'match', sent: 'gradeAnswer("Blue", "  blue ")', expected: 'true', call_expr: 'gradeAnswer("Blue", "  blue ")' },
        { name: 'hero', sent: 'new HeroCard("Pip", 10).addCoins(5)', expected: '15', call_expr: 'new HeroCard("Pip", 10).addCoins(5)' },
      ],
      submit_cases: [
        { name: 'null_safe', sent: 'gradeAnswer("Blue", null)', expected: 'false', call_expr: 'gradeAnswer("Blue", null)' },
      ],
    },
  },
  {
    stage_number: 5,
    title: 'PixelDesk Mini Quiz Engine Finale',
    difficulty: 'medium',
    instructions: 'Build `scoreQuiz(questions, userAnswers)`: `questions` is `[{ answer, points }]` and `userAnswers` is an array of user strings. Count total earned points where trimmed/lowercased strings match!',
    code_example: 'scoreQuiz([{ answer: "4", points: 10 }], [" 4 "]) // -> 10',
    hints: ['Loop `i` from `0` to `questions.length - 1`.', 'Handle missing `userAnswers[i]` safely.'],
    test_command: 'stage_5',
    docker_test_image: 'forge-sandbox-node-ts:v1',
    timeout_seconds: 30,
    expected_exit_code: 0,
    estimated_minutes: 15,
    starter_files: {
      'index.js': 'function scoreQuiz(questions, userAnswers) {\n  return 0;\n}\n',
    },
    solution_files: {
      'index.js': 'function scoreQuiz(questions, userAnswers) {\n  let total = 0;\n  for (let i = 0; i < questions.length; i++) {\n    const q = questions[i];\n    const ans = userAnswers[i];\n    if (q && ans != null && String(q.answer).trim().toLowerCase() === String(ans).trim().toLowerCase()) {\n      total += q.points || 0;\n    }\n  }\n  return total;\n}\n',
    },
    evaluation: {
      mode: 'function_tests',
      language: 'javascript',
      entry_file: 'index.js',
      fn_name: 'scoreQuiz',
      run_cases: [
        { name: 'two_qs', sent: 'scoreQuiz([{answer:"hi",points:10},{answer:"5",points:20}], [" HI ", "3"])', expected: '10', args: [[{ answer: 'hi', points: 10 }, { answer: '5', points: 20 }], [' HI ', '3']] },
      ],
      submit_cases: [
        { name: 'missing_ans', sent: 'scoreQuiz([{answer:"a",points:15}], [])', expected: '0', args: [[{ answer: 'a', points: 15 }], []] },
      ],
    },
  },
];
