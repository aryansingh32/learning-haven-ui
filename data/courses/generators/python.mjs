/**
 * Python Class-5 W3Schools + Boot.dev Multi-Lesson Course Generator (RoboPet & Snack Shop Arcade)
 * 15 Chapters -> 45 tested interactive lessons -> 5 tested Build Stages -> 20 judged Problems -> 15 Folio cards
 */
import { writeCoursePackage, buildClass5LessonDoc } from './shared-builder.mjs';
import { PYTHON_CH_4_TO_9, PYTHON_BUILD_STAGES } from './python-parts-a.mjs';
import { PYTHON_CH_10_TO_15, PYTHON_PROBLEMS } from './python-parts-b.mjs';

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
  doc_blocks: buildClass5LessonDoc({ exampleLang: 'python', ...docSpec }),
  assignment_md: assignment,
  short_docs_md: shortDocs,
  visualizer,
  tutorial_md: tutorial,
  hints,
  starter_files: { 'main.py': starter },
  solution_files: { 'main.py': solution },
  evaluation: { language: 'python', entry_file: 'main.py', ...evalSpec },
});

const pySpec = {
  lang: 'python',
  display_name: 'Python (RoboPet Arcade)',
  course: {
    slug: 'python-zero-to-production',
    title: 'Python: From First Line to Mini Apps',
    subtitle: 'Learn Python with clear Class-5 stories, coin-jar pictures, and instant mini coding challenges.',
    description:
      'Build a friendly RoboPet & Snack Shop step by step across 15 bite-sized chapters, 45 interactive coding lessons, and 20 fun coding puzzles.',
    difficulty_level: 'beginner',
    estimated_hours: 18,
    is_premium: false,
    is_published: true,
    program_slug: 'python-cli-service-builder',
    theme: 'RoboPet & Snack Shop Arcade',
  },
  apprenticeship_program: {
    slug: 'python-cli-service-builder',
    title: 'RoboPet & Snack Shop Python Builder',
    short_tagline: 'Build a friendly RoboPet greeter, coin counter, snack counter, quiz board, and mini shop in Python.',
    description: 'Five playful Python stages growing from printing greetings and counting coins up to lists, name-tag bags, and a complete RoboPet Mini Shop.',
    difficulty_level: 'beginner',
    duration_days: 30,
    tech_stack: ['Python 3.12', 'Boxes & Math', 'If-Else & Loops', 'Lists & Dicts', 'Mini Shop'],
    what_you_build: 'A friendly RoboPet & Snack Shop helper in Python.',
    what_you_learn: 'Printing, variables, math, if-else gates, loops, functions, lists, dicts, error guards, and classes.',
    product_contract: 'Clean beginner Python functions tested with real inputs and helpful error clues.',
  },
  chapters: [
    // CHAPTER 1
    {
      chapter_number: 1,
      title: 'Say Hi & Do Quick Math',
      topic_tag: 'Printing & Math',
      difficulty: 'BEGINNER',
      est_seconds: 900,
      story_hook:
        'Welcome to RoboPet Arcade! Your new robot puppy Pip just woke up.\n\nRight now Pip cannot speak on screen. Even simple scores show up blank.\n\nLet us teach Pip to print friendly messages and count shiny tokens in seconds!',
      lessons: [
        L('py-ch1-l1', 'Make Pip Say Hello', 'print()', {
          ruleHeading: 'Rule 1: print() writes text on screen',
          ruleSummary: 'Put words inside quotes `"..."` inside `print()`. Python shows your words line by line from top to bottom.',
          analogy: 'Think of `print()` like typing a message onto a big arcade scoreboard.',
          exampleTitle: 'See how print() shows two lines',
          exampleCode: 'print("Hello friend!")\nprint("Pip is awake!")',
          exampleExpected: 'Hello friend!\nPip is awake!',
          walkthroughLines: [
            'Line 1 prints `Hello friend!`.',
            'Line 2 prints `Pip is awake!` right below it.',
          ],
          oopsBody: 'If you forget the closing quote `"`, Python stops with a **SyntaxError**. That just means "I noticed a missing sticker quote!"',
          bonusBody: 'Python checks your quotes across the whole file before running line 1.',
        }, {
          assignment: 'Change `main.py` so Pip prints:\n1. `Hello RoboPet!`\n2. `Ready to play!`',
          shortDocs: '### Printing Words\n- Use `print("your text")`\n- Keep `print` all lowercase!\n- Always match opening and closing `"quotes"`.',
          visualizer: {
            title: 'How Python Runs Top-to-Bottom',
            notes: 'Python checks spelling first, then runs line 1, then line 2.',
            frames: [
              { array: ['Check Quotes', 'Line 1', 'Line 2'], highlight: [0], caption: 'Step 1: Python checks all quotes and brackets first.' },
              { array: ['OK', 'Hello RoboPet!', 'Line 2'], highlight: [1], caption: 'Step 2: Line 1 prints Hello RoboPet!' },
              { array: ['OK', 'Hello RoboPet!', 'Ready to play!'], highlight: [2], caption: 'Step 3: Line 2 prints Ready to play!' },
            ],
          },
          tutorial: 'Write two separate lines:\n```python\nprint("Hello RoboPet!")\nprint("Ready to play!")\n```',
          hints: ['Spell `print` in lowercase.', 'Put exact text inside double quotes.', 'Put `Ready to play!` on the second line.'],
          starter: '# Fix the missing quote and add line 2!\nprint("Hello RoboPet!)\n',
          solution: 'print("Hello RoboPet!")\nprint("Ready to play!")\n',
          evalSpec: { mode: 'stdout', expected_stdout: 'Hello RoboPet!\nReady to play!' },
        }),
        L('py-ch1-l2', 'Words vs Real Numbers', 'Numbers & Math', {
          ruleHeading: 'Rule 2: Quotes make words; no quotes make math',
          ruleSummary: 'Python adds numbers like `10 + 5` ONLY when there are NO quotes around them.',
          analogy: 'A birthday card saying `"5 + 2"` keeps the text, while 5 coins + 2 coins gives 7 coins.',
          exampleTitle: 'Quotes keep text, no quotes calculate',
          exampleCode: 'print("10 + 5")\nprint(10 + 5)',
          exampleExpected: '10 + 5\n15',
          walkthroughLines: [
            'Line 1 has quotes, so Python prints `"10 + 5"` as a sticker.',
            'Line 2 has no quotes, so Python adds `10 + 5` first and prints `15`.',
          ],
          oopsBody: 'Printing `print("10 + 5")` instead of `print(10 + 5)` prints `"10 + 5"` instead of `15`!',
        }, {
          assignment: 'Print the total of `25 + 15` coins, then `50 - 12` coins using math (no quotes!).',
          shortDocs: '### Quick Math Operators\n- `+` add\n- `-` subtract\n- `*` multiply\n- `//` whole division (drops leftovers)',
          hints: ['Remove quotes around `25 + 15`.', 'Second line should be `print(50 - 12)`.'],
          starter: 'print("25 + 15")\nprint(50)\n',
          solution: 'print(25 + 15)\nprint(50 - 12)\n',
          evalSpec: { mode: 'stdout', expected_stdout: '40\n38' },
        }),
        L('py-ch1-l3', 'Join Words and Scores', 'Multi-Value Print', {
          ruleHeading: 'Rule 3: Use commas inside print()',
          ruleSummary: 'Separate words and numbers with a comma `,` inside `print()`. Python puts a neat space between them!',
          analogy: 'A comma acts like placing two stickers side by side with a finger space.',
          exampleTitle: 'Print a label and a number',
          exampleCode: 'print("Coins:", 12 * 3)',
          exampleExpected: 'Coins: 36',
          walkthroughLines: ['`"Coins:"` is text.', '`12 * 3` becomes `36`.', 'Comma joins them as `Coins: 36`.'],
          oopsBody: 'Writing `"Coins: " + 36` causes a **TypeError**. Use a comma `"Coins:", 36` instead!',
        }, {
          assignment: 'Print `Total Stars:` followed by `8 * 4` on line 1, and `Bonus:` followed by `10 + 5` on line 2.',
          hints: ['Use a comma between `"Total Stars:"` and `8 * 4`.', 'Let Python multiply `8 * 4` for you.'],
          starter: 'print("Total Stars:", 0)\nprint("Bonus:", 0)\n',
          solution: 'print("Total Stars:", 8 * 4)\nprint("Bonus:", 10 + 5)\n',
          evalSpec: { mode: 'stdout', expected_stdout: 'Total Stars: 32\nBonus: 15' },
        }),
      ],
      quiz_questions: [
        { question: 'What does `print("4 + 4")` show on screen?', options: ['8', '4 + 4', '44', 'Nothing'], correctAnswer: '4 + 4', explanation: 'Quotes turn `4 + 4` into plain text instead of math.' },
        { question: 'How do you safely print text and a number together in `print()`?', options: ['Use a comma: print("Age:", 11)', 'Forget quotes around text', 'Put + between text and number', 'Write PRINT in capitals'], correctAnswer: 'Use a comma: print("Age:", 11)', explanation: 'Commas inside `print()` automatically convert numbers and add a clean space.' },
        { question: 'If line 3 has a missing quote `"`, what happens when you run the file?', options: ['Lines 1 and 2 print first', 'Nothing runs; Python asks you to fix the SyntaxError first', 'Python prints the quote automatically', 'Only line 3 is skipped'], correctAnswer: 'Nothing runs; Python asks you to fix the SyntaxError first', explanation: 'Python checks the whole file for matching quotes and brackets before starting line 1.' },
      ],
      connection_map: 'You made Pip talk and do quick math with `print()`. Next chapter we store scores in labelled coin jars called variables!',
      recall_questions: ['Why does `print(10 + 2)` print `12` while `print("10 + 2")` prints `10 + 2`?', 'Why use `,` instead of `+` between a word and a number?'],
      identity_affirmation: 'Awesome start! You wrote real running Python code and squashed your first SyntaxError.',
      celebration_message: 'Pip says woof! Chapter 1 cleared!',
      folio_card: {
        slug: 'py-c1-print-math',
        title: 'print() & Quick Math',
        category: 'Basics',
        summary_md: 'Use `print()` to show words inside quotes `"..."`, numbers without quotes, and commas `,` to join them cleanly.',
        code_snippet: 'print("Score:", 10 + 5)',
      },
    },

    // CHAPTER 2
    {
      chapter_number: 2,
      title: 'Labelled Jars (Variables)',
      topic_tag: 'Variables',
      difficulty: 'BEGINNER',
      est_seconds: 960,
      story_hook:
        'Pip won 20 coins in the morning and 15 more at lunch.\n\nIf we only type `20` directly, Pip forgets the score two seconds later!\n\nWe need labelled jars on a desk — in Python, those are called **variables**.',
      lessons: [
        L('py-ch2-l1', 'Name Your First Jar', 'Assign Variables', {
          ruleHeading: 'Rule 1: label = value puts a value inside a named jar',
          ruleSummary: 'Write a simple name on the left, `=`, and the value on the right. Then use the label anywhere!',
          analogy: 'Stick a tape label `"coins"` onto a glass jar and drop `25` tokens inside.',
          exampleTitle: 'Store hero name and coins',
          exampleCode: 'pet_name = "Pip"\ncoins = 25\nprint(pet_name, coins)',
          exampleExpected: 'Pip 25',
          walkthroughLines: ['`pet_name = "Pip"` stores text.', '`coins = 25` stores an integer.', '`print(pet_name, coins)` reads both jars.'],
          oopsBody: 'Variable names cannot start with a number (like `1score`) or contain spaces (`my score`). Use underscores like `my_score`!',
        }, {
          assignment: 'Create `snack = "Apple"` and `price = 12`. Then print `"Snack:"`, `snack`, `price`.',
          shortDocs: '### Good Variable Names\n- Start with a letter or `_`\n- Use lowercase with underscores: `pet_score`\n- Never put quotes around the variable name when reading it!',
          visualizer: {
            title: 'How Jars Hold & Swap Values',
            frames: [
              { array: ['coins = 10', 'bonus = 5', 'total = ?'], highlight: [0], caption: 'Step 1: Label coins holds 10.' },
              { array: ['coins = 10', 'bonus = 5', 'total = 15'], highlight: [2], caption: 'Step 2: Add coins + bonus -> total holds 15.' },
              { array: ['coins = 20', 'bonus = 5', 'total = 15'], swapped: [0], caption: 'Step 3: coins can be updated anytime with coins = 20!' },
            ],
          },
          hints: ['Write `snack = "Apple"` and `price = 12`.', 'Write `print("Snack:", snack, price)`.'],
          starter: '# Create snack and price variables below\n',
          solution: 'snack = "Apple"\nprice = 12\nprint("Snack:", snack, price)\n',
          evalSpec: { mode: 'stdout', expected_stdout: 'Snack: Apple 12' },
        }),
        L('py-ch2-l2', 'Update Your Score Jar', 'Reassigning Variables', {
          ruleHeading: 'Rule 2: Jars can change what they hold',
          ruleSummary: 'Write `coins = coins + 10` (or `coins += 10`) to take what is already in the jar, add 10, and put it back.',
          analogy: 'You count 30 coins in your piggy bank, add 10 more, and now it holds 40.',
          exampleTitle: 'Add points to score',
          exampleCode: 'score = 30\nscore = score + 10\nscore -= 5\nprint(score)',
          exampleExpected: '35',
          walkthroughLines: ['Starts at `30`.', '`+ 10` makes `40`.', '`-= 5` takes away 5 -> `35`.'],
          oopsBody: 'Remember `=` means "put into this jar", NOT equals in math class! So `score = score + 1` makes total sense.',
        }, {
          assignment: 'Start with `hp = 100`. Subtract `25` damage, then add `15` shield, and print `hp`.',
          hints: ['Write `hp = 100`, then `hp = hp - 25`, then `hp = hp + 15`.'],
          starter: 'hp = 100\n# Subtract 25 and add 15\nprint(hp)\n',
          solution: 'hp = 100\nhp = hp - 25\nhp = hp + 15\nprint(hp)\n',
          evalSpec: { mode: 'stdout', expected_stdout: '90' },
        }),
        L('py-ch2-l3', 'Super Clean f-Strings', 'f-strings', {
          ruleHeading: 'Rule 3: f"..." puts variables right inside text',
          ruleSummary: 'Put an `f` right before the first quote, then drop any variable name inside curly brackets `{ }`!',
          analogy: 'Think of `{ }` like blank fill-in slots on a printed award certificate.',
          exampleTitle: 'Make a clean player card',
          exampleCode: 'name = "Maya"\nlevel = 4\nprint(f"{name} reached level {level}!")',
          exampleExpected: 'Maya reached level 4!',
          walkthroughLines: ['`f"` tells Python to fill in slots.', '`{name}` becomes `Maya` and `{level}` becomes `4`.'],
          oopsBody: 'If you forget the little `f` before `"..."`, Python prints literal `{name}` instead of Maya!',
          bonusBody: 'Python has 4 main starter data types: `str` (words), `int` (whole numbers), `float` (decimals like `4.5`), and `bool` (`True`/`False`).',
        }, {
          assignment: 'Set `hero = "Leo"` and `coins = 50`. Print `Leo has 50 coins!` using an `f-string`.',
          hints: ['Put `f` right before the opening quote.', 'Wrap `{hero}` and `{coins}` in curly braces.'],
          starter: 'hero = "Leo"\ncoins = 50\nprint("hero has coins!")\n',
          solution: 'hero = "Leo"\ncoins = 50\nprint(f"{hero} has {coins} coins!")\n',
          evalSpec: { mode: 'stdout', expected_stdout: 'Leo has 50 coins!' },
        }),
      ],
      quiz_questions: [
        { question: 'Which variable name is valid in Python?', options: ['pet age', '2nd_pet', 'pet_age', 'pet-age'], correctAnswer: 'pet_age', explanation: 'Python names use letters, numbers (not first!), and underscores `_`.' },
        { question: 'If `xp = 10` and you run `xp = xp + 5`, what is `xp` now?', options: ['10', '5', '15', 'Error'], correctAnswer: '15', explanation: 'Python computes `10 + 5 = 15` on the right, then stores `15` back into `xp`.' },
        { question: 'What prints if you forget the `f` in `print("Hi {name}")`?', options: ['Hi Leo', 'Hi {name}', 'SyntaxError', 'Hi'], correctAnswer: 'Hi {name}', explanation: 'Without `f` before the quotes, `{name}` stays plain text.' },
      ],
      connection_map: 'Variables hold our values cleanly! Next we teach Pip how to say Yes or No using `if` and `else` gates.',
      recall_questions: ['What happens if you omit `f` before an f-string?', 'How do you add 5 to an existing `coins` variable?'],
      identity_affirmation: 'You can now store, update, and format data like a real programmer!',
      celebration_message: 'You mastered Variables & f-strings!',
      folio_card: {
        slug: 'py-c2-variables-fstrings',
        title: 'Variables & f-Strings',
        category: 'Basics',
        summary_md: 'Store values with `name = value`, update with `+=`, and format nicely using `f"Hi {name}!"`.',
        code_snippet: 'coins = 10\ncoins += 5\nprint(f"Total: {coins}")',
      },
    },

    // CHAPTER 3 (BUILD STAGE 1!)
    {
      chapter_number: 3,
      title: 'Choice Gates (If & Else)',
      topic_tag: 'If-Else Gates',
      difficulty: 'BEGINNER',
      est_seconds: 1080,
      project_stage_number: 1,
      story_hook:
        'A rollercoaster ride has a height ruler at the gate.\n\nTall enough? Gate swings open! Too short? Polite smile and grow a little more!\n\nLet us write smart **if / elif / else** gates in Python AND build Stage 1 of RoboPet!',
      lessons: [
        L('py-ch3-l1', 'Ask True or False Questions', 'Comparisons & If', {
          ruleHeading: 'Rule 1: `==` checks equal; `>=` checks at least',
          ruleSummary: 'An `if` line ends with `:` and its action lines are indented 4 spaces underneath.',
          analogy: 'Like a club secret password check: right password -> step inside!',
          exampleTitle: 'Height gate check',
          exampleCode: 'height = 135\nif height >= 120:\n    print("Ride open!")\nelse:\n    print("Wait a bit!")',
          exampleExpected: 'Ride open!',
          walkthroughLines: ['`height >= 120` is `True`.', 'Notice 4 spaces before `print(...)`!', '`else:` only runs when the `if` was `False`.'],
          oopsBody: 'Use TWO equals signs `==` to compare, NOT one `=`. And never forget the colon `:` at the end of `if` and `else`!',
        }, {
          assignment: 'Finish `check_age(age)`: return `"Welcome"` if `age >= 10`, otherwise return `"Too young"`.',
          shortDocs: '### Comparison Signs\n- `==` equal to\n- `!=` not equal\n- `>` greater, `<` less\n- `>=` greater or equal',
          hints: ['Indent `return "Welcome"` by 4 spaces under `if age >= 10:`.', 'Add `return "Too young"` inside `else:`.'],
          starter: 'def check_age(age):\n    # Return "Welcome" if age >= 10 else "Too young"\n    return ""\n',
          solution: 'def check_age(age):\n    if age >= 10:\n        return "Welcome"\n    return "Too young"\n',
          evalSpec: {
            mode: 'function_tests',
            fn_name: 'check_age',
            run_cases: [
              { name: 'age_11', sent: 'check_age(11)', expected: 'Welcome', args: [11] },
              { name: 'age_8', sent: 'check_age(8)', expected: 'Too young', args: [8] },
            ],
            submit_cases: [
              { name: 'exact_10', sent: 'check_age(10)', expected: 'Welcome', args: [10] },
            ],
          },
        }),
        L('py-ch3-l2', 'More Than Two Choices (elif)', 'elif Chains', {
          ruleHeading: 'Rule 2: `elif` means "otherwise, check this next"',
          ruleSummary: 'Use `if ... elif ... else` when there are 3 or more paths like Gold, Silver, and Bronze prizes.',
          analogy: 'Sorting coins into Big Jar (`>= 100`), Medium Jar (`>= 50`), or Small Jar (`else`).',
          exampleTitle: 'Award ticket badge',
          exampleCode: 'score = 85\nif score >= 90:\n    print("Gold")\nelif score >= 70:\n    print("Silver")\nelse:\n    print("Bronze")',
          exampleExpected: 'Silver',
          walkthroughLines: ['Checks `>= 90` first (`False`).', 'Checks `>= 70` second (`True`) -> stops right after printing `"Silver"`.'],
          oopsBody: 'Put the BIGGEST number check first! Checking `>= 70` before `>= 90` steals 95 into Silver.',
        }, {
          assignment: 'Finish `ticket_price(age)`: under 5 -> `0`, under 13 -> `50`, everyone else -> `100`.',
          hints: ['First `if age < 5: return 0`.', 'Then `elif age < 13: return 50`.', 'End with `return 100`.'],
          starter: 'def ticket_price(age):\n    # Under 5 free (0), under 13 is 50, else 100\n    return 0\n',
          solution: 'def ticket_price(age):\n    if age < 5:\n        return 0\n    elif age < 13:\n        return 50\n    return 100\n',
          evalSpec: {
            mode: 'function_tests',
            fn_name: 'ticket_price',
            run_cases: [
              { name: 'toddler', sent: 'ticket_price(4)', expected: '0', args: [4] },
              { name: 'class5', sent: 'ticket_price(11)', expected: '50', args: [11] },
            ],
            submit_cases: [
              { name: 'adult', sent: 'ticket_price(20)', expected: '100', args: [20] },
              { name: 'edge_13', sent: 'ticket_price(13)', expected: '100', args: [13] },
            ],
          },
        }),
        L('py-ch3-l3', 'Both True (`and`) or Either True (`or`)', 'and / or', {
          ruleHeading: 'Rule 3: Combine two questions cleanly',
          ruleSummary: '`and` needs BOTH sides True. `or` only needs ONE side True. `not` flips True to False.',
          analogy: 'Movie VIP: need ticket **and** popcorn voucher? Or weekend **or** holiday?',
          exampleTitle: 'Vault door check',
          exampleCode: 'has_key = True\nenergy = 15\nif has_key and energy >= 10:\n    print("Door unlocked!")',
          exampleExpected: 'Door unlocked!',
          walkthroughLines: ['Both `has_key` AND `energy >= 10` are `True`.', 'Door opens!'],
          oopsBody: 'Never write `if x == 1 or 2:`! Write the full question on both sides: `if x == 1 or x == 2:`.',
        }, {
          assignment: 'Finish `can_adopt_pet(coins, parent_ok)`: return `True` ONLY when `coins >= 30` AND `parent_ok` is True.',
          hints: ['Write `if coins >= 30 and parent_ok: return True`.', 'Otherwise return `False`.'],
          starter: 'def can_adopt_pet(coins, parent_ok):\n    return False\n',
          solution: 'def can_adopt_pet(coins, parent_ok):\n    return coins >= 30 and bool(parent_ok)\n',
          evalSpec: {
            mode: 'function_tests',
            fn_name: 'can_adopt_pet',
            run_cases: [
              { name: 'ready', sent: 'can_adopt_pet(40, True)', expected: 'true', args: [40, true] },
              { name: 'low_coins', sent: 'can_adopt_pet(20, True)', expected: 'false', args: [20, true] },
            ],
            submit_cases: [
              { name: 'no_parent', sent: 'can_adopt_pet(50, False)', expected: 'false', args: [50, false] },
            ],
          },
        }),
      ],
      quiz_questions: [
        { question: 'Which operator asks "Are these two equal?" in an `if` check?', options: ['=', '==', '=>', ':='], correctAnswer: '==', explanation: '`==` compares values; `=` stores values in a variable.' },
        { question: 'When does an `else:` block run?', options: ['Always', 'Only when the `if` and all `elif` conditions were False', 'Before `if`', 'Only on Mondays'], correctAnswer: 'Only when the `if` and all `elif` conditions were False', explanation: '`else:` is the fallback safety net when earlier gates did not match.' },
        { question: 'Which gives `True` when `a = 5` and `b = 2`?', options: ['a > 10 and b > 1', 'a > 10 or b > 1', 'a == 2', 'b > 10'], correctAnswer: 'a > 10 or b > 1', explanation: 'With `or`, only ONE side (`b > 1`) needs to be True!' },
      ],
      connection_map: 'You can now build smart decision rules AND unlock Build Milestone 1 (RoboPet Greeter)! Next chapter makes Python repeat tasks without copy-pasting.',
      recall_questions: ['Why put larger checks before smaller checks in `if / elif`?', 'What is the difference between `and` and `or`?'],
      identity_affirmation: 'You just unlocked conditional logic AND your first real Build Milestone!',
      celebration_message: 'Decision Gates + Build Milestone 1 unlocked!',
      folio_card: {
        slug: 'py-c3-if-elif-else',
        title: 'Decision Gates (if / elif / else)',
        category: 'Control Flow',
        summary_md: 'Compare values with `==`, `>=`, `<`, indent actions 4 spaces, and combine checks with `and` / `or`.',
        code_snippet: 'if coins >= 50:\n    print("Gold!")\nelif coins >= 20:\n    print("Silver!")\nelse:\n    print("Keep going!")',
      },
    },
  ],
  build_stages: PYTHON_BUILD_STAGES,
  spellbook_cards: [],
  problems: PYTHON_PROBLEMS,
};

pySpec.chapters = [...pySpec.chapters, ...PYTHON_CH_4_TO_9, ...PYTHON_CH_10_TO_15];
pySpec.spellbook_cards = pySpec.chapters.map((c, idx) => ({
  ...c.folio_card,
  chapter_number: c.chapter_number,
  language: 'python',
  order_index: (idx + 1) * 10,
}));

export function buildPython() {
  writeCoursePackage(pySpec);
  return pySpec;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  buildPython();
}
