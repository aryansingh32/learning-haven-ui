/**
 * Python Chapters 4–9 (Class-5 W3Schools + Boot.dev 3-lesson Challenges) + Build Stages 1–5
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

export const PYTHON_CH_4_TO_9 = [
  // CHAPTER 4
  {
    chapter_number: 4,
    title: 'Repeat Without Typing Twice (For Loops)',
    topic_tag: 'For Loops',
    difficulty: 'BEGINNER',
    est_seconds: 960,
    story_hook:
      'Pip needs to hand out 50 snack tickets before the party starts.\n\nWriting `print("Ticket!")` fifty separate times would hurt your fingers!\n\nA **for loop** lets you write the line ONCE and tell Python how many times to repeat it.',
    lessons: [
      L('py-ch4-l1', 'Count With range()', 'For & Range', {
        ruleHeading: 'Rule 1: `for i in range(n):` repeats n times',
        ruleSummary: '`range(5)` gives `0, 1, 2, 3, 4` — five steps starting at zero.',
        analogy: 'Like ringing a bell once for each kid standing in a 5-kid line.',
        exampleTitle: 'Count from 1 to 3',
        exampleCode: 'for num in range(1, 4):\n    print("Wave", num)',
        exampleExpected: 'Wave 1\nWave 2\nWave 3',
        walkthroughLines: [
          '`range(1, 4)` starts at `1` and stops RIGHT BEFORE `4` (`1, 2, 3`).',
          'Python runs the indented line once per number.',
        ],
        oopsBody: 'Remember `range(1, 4)` stops at `3`, NOT `4`! Put `end + 1` as the stop number.',
      }, {
        assignment: 'Print numbers `1` through `5`, each on its own line, using a `for` loop.',
        shortDocs: '### Range Shortcuts\n- `range(5)` -> `0, 1, 2, 3, 4`\n- `range(1, 6)` -> `1, 2, 3, 4, 5`\n- `range(0, 10, 2)` -> `0, 2, 4, 6, 8`',
        visualizer: {
          title: 'Inside `for num in range(1, 4)`',
          frames: [
            { array: ['1', '2', '3'], highlight: [0], pointer_labels: { num: 0 }, caption: 'Turn 1: num is 1.' },
            { array: ['1', '2', '3'], highlight: [1], pointer_labels: { num: 1 }, caption: 'Turn 2: num becomes 2.' },
            { array: ['1', '2', '3'], highlight: [2], pointer_labels: { num: 2 }, caption: 'Turn 3: num becomes 3, then stops!' },
          ],
        },
        hints: ['Use `range(1, 6)` to include `5`.', 'Put `print(num)` indented 4 spaces inside the loop.'],
        starter: '# Print 1, 2, 3, 4, 5 using for + range\nfor n in range(1, 4):\n    print(n)\n',
        solution: 'for n in range(1, 6):\n    print(n)\n',
        evalSpec: { mode: 'stdout', expected_stdout: '1\n2\n3\n4\n5' },
      }),
      L('py-ch4-l2', 'Add Scores in a Total Jar', 'Accumulator', {
        ruleHeading: 'Rule 2: Keep a `total = 0` jar outside the loop',
        ruleSummary: 'Set `total = 0` BEFORE the loop starts. Inside the loop, add each turn into `total`.',
        analogy: 'Dropping 1 coin per turn into one shared piggy bank until all turns finish.',
        exampleTitle: 'Sum 1 + 2 + 3',
        exampleCode: 'def sum_up_to(n):\n    total = 0\n    for i in range(1, n + 1):\n        total += i\n    return total',
        walkthroughLines: ['Start `total = 0` outside.', 'Add each `i` from `1` up to `n`.', 'Return `total` AFTER the loop finishes!'],
        oopsBody: 'Do NOT put `total = 0` inside the loop — that resets your coins to zero every turn!',
      }, {
        assignment: 'Finish `count_coins(days)`: each day `d` from `1` to `days` gives `d * 2` coins. Return the grand total.',
        hints: ['Set `total = 0` before `for d in range(1, days + 1):`.', 'Inside the loop add `d * 2` to `total`.'],
        starter: 'def count_coins(days):\n    total = 0\n    # Add d * 2 for every day from 1 to days\n    return total\n',
        solution: 'def count_coins(days):\n    total = 0\n    for d in range(1, days + 1):\n        total += d * 2\n    return total\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'count_coins',
          run_cases: [
            { name: 'three_days', sent: 'count_coins(3)', expected: '12', args: [3] },
            { name: 'one_day', sent: 'count_coins(1)', expected: '2', args: [1] },
          ],
          submit_cases: [
            { name: 'five_days', sent: 'count_coins(5)', expected: '30', args: [5] },
            { name: 'zero_days', sent: 'count_coins(0)', expected: '0', args: [0] },
          ],
        },
      }),
      L('py-ch4-l3', 'Skip or Count Special Numbers', 'Loop + If', {
        ruleHeading: 'Rule 3: Put `if` inside a `for` loop',
        ruleSummary: 'Check each item in your loop using `if` so you only count the winners.',
        analogy: 'Picking ONLY red marbles out of a jar one by one.',
        exampleTitle: 'Count even numbers cleanly',
        exampleCode: 'def count_evens(n):\n    evens = 0\n    for x in range(1, n + 1):\n        if x % 2 == 0:\n            evens += 1\n    return evens',
        walkthroughLines: ['`x % 2` gives the division remainder.', 'Remainder `0` means `x` is even!'],
        oopsBody: 'Check `% 2 == 0` carefully — two equals signs, and indent `evens += 1` inside the `if`!',
      }, {
        assignment: 'Finish `count_bonus_steps(n)`: count how many numbers from `1` to `n` divide cleanly by `3` (`x % 3 == 0`).',
        hints: ['Loop `for x in range(1, n + 1):`.', 'If `x % 3 == 0`, add `1` to `count`.'],
        starter: 'def count_bonus_steps(n):\n    count = 0\n    return count\n',
        solution: 'def count_bonus_steps(n):\n    count = 0\n    for x in range(1, n + 1):\n        if x % 3 == 0:\n            count += 1\n    return count\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'count_bonus_steps',
          run_cases: [
            { name: 'to_6', sent: 'count_bonus_steps(6)', expected: '2', args: [6] },
            { name: 'to_10', sent: 'count_bonus_steps(10)', expected: '3', args: [10] },
          ],
          submit_cases: [
            { name: 'to_2', sent: 'count_bonus_steps(2)', expected: '0', args: [2] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'What numbers does `range(1, 5)` generate?', options: ['1, 2, 3, 4, 5', '1, 2, 3, 4', '0, 1, 2, 3, 4', '2, 3, 4, 5'], correctAnswer: '1, 2, 3, 4', explanation: '`range(start, stop)` stops right BEFORE the stop number.' },
      { question: 'Where must `total = 0` be placed when adding inside a loop?', options: ['Right before the loop starts', 'At the very bottom', 'Inside the loop body', 'Inside print()'], correctAnswer: 'Right before the loop starts', explanation: 'If placed inside the loop, `total` resets to zero on every single step!' },
      { question: 'How do you check if `num` divides evenly by 5?', options: ['num / 5 == 0', 'num % 5 == 0', 'num * 5 == 0', 'num + 5 == 0'], correctAnswer: 'num % 5 == 0', explanation: 'The `%` operator checks the leftover remainder after dividing.' },
    ],
    connection_map: 'Now you can repeat fixed turns with `for`. Next we handle loops where we do NOT know how many turns it takes (`while`)!',
    recall_questions: ['Why does `range(1, 4)` stop at 3?', 'Where should your counter start before a loop?'],
    identity_affirmation: 'You automated counting and filtering with loops!',
    celebration_message: 'For-loops conquered!',
    folio_card: {
      slug: 'py-c4-for-loops',
      title: 'For Loops & Accumulators',
      category: 'Loops',
      summary_md: 'Repeat clean steps with `for x in range(1, n + 1):` and keep totals in a variable created before the loop.',
      code_snippet: 'total = 0\nfor i in range(1, 6):\n    total += i',
    },
  },

  // CHAPTER 5
  {
    chapter_number: 5,
    title: 'Keep Going Until Done (While Loops)',
    topic_tag: 'While Loops',
    difficulty: 'BEGINNER',
    est_seconds: 960,
    story_hook:
      'Pip plays a rocket countdown and battery drain game.\n\nSometimes you do NOT know the turn count ahead of time. You just keep going **while** battery > 0!\n\nLet us master safe `while` loops that ALWAYS know when to stop.',
    lessons: [
      L('py-ch5-l1', 'Rocket Countdown', 'Basic While', {
        ruleHeading: 'Rule 1: `while condition:` runs as long as the rule is True',
        ruleSummary: 'Check the rule first. If True, run the body, change the counter, and check again!',
        analogy: 'Pour water cup by cup **while** there is still juice left in the pitcher.',
        exampleTitle: 'Count down 3, 2, 1',
        exampleCode: 'n = 3\nwhile n > 0:\n    print(n)\n    n -= 1\nprint("Go!")',
        exampleExpected: '3\n2\n1\nGo!',
        walkthroughLines: ['Starts at `3`.', '`n -= 1` makes sure `n` reaches `0`.', 'Loop stops cleanly and prints `Go!`.'],
        oopsBody: 'If you forget `n -= 1`, `n` stays `3` forever! Every `while` loop needs one line moving toward stopping.',
      }, {
        assignment: 'Countdown from `4` down to `1`, then print `Blastoff!` on the last line.',
        shortDocs: '### While Safety Rule\n1. Start your counter\n2. Write `while` rule\n3. Update counter inside!',
        hints: ['Start `n = 4`.', 'Loop `while n > 0:` and print `n`, then `n -= 1`.', 'Print `"Blastoff!"` outside the loop.'],
        starter: 'n = 4\n# Loop down to 1, then print Blastoff!\n',
        solution: 'n = 4\nwhile n > 0:\n    print(n)\n    n -= 1\nprint("Blastoff!")\n',
        evalSpec: { mode: 'stdout', expected_stdout: '4\n3\n2\n1\nBlastoff!' },
      }),
      L('py-ch5-l2', 'Count Turns Until Ready', 'Turns Counter', {
        ruleHeading: 'Rule 2: Track steps taken inside a while loop',
        ruleSummary: 'Increase a `turns` counter inside `while` to count how many steps it took to reach your goal.',
        analogy: 'Counting how many coins you drop into a piggy bank before you hit 50 coins!',
        exampleTitle: 'Count jumps to cross gap',
        exampleCode: 'def jumps_needed(gap, step):\n    pos = 0\n    jumps = 0\n    while pos < gap:\n        pos += step\n        jumps += 1\n    return jumps',
        walkthroughLines: ['Checks `pos < gap` before each jump.', 'Adds `step` to `pos` and `1` to `jumps`.'],
        oopsBody: 'If `step <= 0`, `pos` would never grow! Check edge inputs first.',
      }, {
        assignment: 'Finish `days_to_save(goal, daily_coins)`: return how many days it takes to reach `>= goal` starting from `0` coins.',
        hints: ['Guard if `daily_coins <= 0`: return `0`.', 'While `saved < goal`: add `daily_coins` and add `1` to `days`.'],
        starter: 'def days_to_save(goal, daily_coins):\n    if daily_coins <= 0:\n        return 0\n    saved = 0\n    days = 0\n    return days\n',
        solution: 'def days_to_save(goal, daily_coins):\n    if daily_coins <= 0:\n        return 0\n    saved = 0\n    days = 0\n    while saved < goal:\n        saved += daily_coins\n        days += 1\n    return days\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'days_to_save',
          run_cases: [
            { name: 'exact', sent: 'days_to_save(20, 5)', expected: '4', args: [20, 5] },
            { name: 'extra_day', sent: 'days_to_save(21, 5)', expected: '5', args: [21, 5] },
          ],
          submit_cases: [
            { name: 'already_zero', sent: 'days_to_save(0, 5)', expected: '0', args: [0, 5] },
          ],
        },
      }),
      L('py-ch5-l3', 'Exit Early With `break`', 'break & continue', {
        ruleHeading: 'Rule 3: `break` stops a loop immediately when you find your treasure',
        ruleSummary: 'Use `break` to jump out early once an answer is found instead of wasting turns.',
        analogy: 'Stop searching your backpack the moment you grab your lost pencil!',
        exampleTitle: 'Find first multiple of 7 above n',
        exampleCode: 'def next_seven(start):\n    cur = start\n    while True:\n        if cur % 7 == 0:\n            return cur\n        cur += 1',
        walkthroughLines: ['Checks each number `cur`.', '`return cur` immediately stops the function and exits the loop.'],
        oopsBody: 'Only use `while True` when you have a crystal-clear guaranteed `return` or `break`!',
      }, {
        assignment: 'Finish `battery_turns(power, cost)`: start at `power` and keep subtracting `cost` while `power >= cost`. Count and return how many full turns Pip can play!',
        hints: ['If `cost <= 0`: return `0`.', 'While `power >= cost`: subtract `cost` and add `1` to `turns`.'],
        starter: 'def battery_turns(power, cost):\n    if cost <= 0:\n        return 0\n    turns = 0\n    return turns\n',
        solution: 'def battery_turns(power, cost):\n    if cost <= 0:\n        return 0\n    turns = 0\n    while power >= cost:\n        power -= cost\n        turns += 1\n    return turns\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'battery_turns',
          run_cases: [
            { name: 'exact_fit', sent: 'battery_turns(10, 2)', expected: '5', args: [10, 2] },
            { name: 'leftover', sent: 'battery_turns(11, 4)', expected: '2', args: [11, 4] },
          ],
          submit_cases: [
            { name: 'not_enough', sent: 'battery_turns(3, 5)', expected: '0', args: [3, 5] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'What causes an infinite `while` loop?', options: ['The condition stays True forever', 'Using print() once', 'Using `else:`', 'A comment with `#`'], correctAnswer: 'The condition stays True forever', explanation: 'If the loop never moves closer to making the rule False (or hitting break), it keeps spinning forever.' },
      { question: 'What does `break` do inside a loop?', options: ['Skips only print', 'Stops the loop right away', 'Doubles the speed', 'Restarts from line 1'], correctAnswer: 'Stops the loop right away', explanation: '`break` exits the loop immediately and moves to the code after it.' },
      { question: 'When is `while` better than `for`?', options: ['When you repeat an action until a rule changes (unknown turns)', 'When printing 1 line', 'When storing your name', 'Never'], correctAnswer: 'When you repeat an action until a rule changes (unknown turns)', explanation: 'Use `for` when counting known ranges/items, and `while` when looping until a condition stops.' },
    ],
    connection_map: 'You now master both `for` and `while` loops! Next we pack code into reusable Mini Recipe Machines (`def` functions) AND tackle Build Milestone 2!',
    recall_questions: ['How do you prevent a `while` loop from running forever?', 'What does `break` do?'],
    identity_affirmation: 'You finished the entire Class-5 Core (Printing, Boxes, Logic, For & While Loops)!',
    celebration_message: 'Level 0 Core Complete!',
    folio_card: {
      slug: 'py-c5-while-loops',
      title: 'While Loops & Stopping Rules',
      category: 'Loops',
      summary_md: 'Repeat unknown turns with `while rule:` and ALWAYS update your variable inside so it stops cleanly.',
      code_snippet: 'while coins >= 5:\n    coins -= 5\n    treats += 1',
    },
  },

  // CHAPTER 6 (BUILD STAGE 2!)
  {
    chapter_number: 6,
    title: 'Mini Recipe Machines (Functions)',
    topic_tag: 'Functions',
    difficulty: 'BEGINNER',
    est_seconds: 1080,
    project_stage_number: 2,
    story_hook:
      'In a real arcade, you do not build a new popcorn machine for every customer!\n\nYou build ONE button-press machine (`def`), pass in inputs, and let `return` hand back the snack.\n\nLet us write clean functions AND complete Stage 2 of RoboPet!',
    lessons: [
      L('py-ch6-l1', 'Define & Return From a Machine', 'def & return', {
        ruleHeading: 'Rule 1: `return` hands back the answer so other code can use it',
        ruleSummary: '`print()` only shows words on screen. `return` hands a real value back to the caller!',
        analogy: 'Think of `print` like reading a score aloud, and `return` like handing you a real gold trophy you can carry.',
        exampleTitle: 'Double points helper',
        exampleCode: 'def double_points(p):\n    return p * 2\n\nprint(double_points(15) + 5)',
        exampleExpected: '35',
        walkthroughLines: ['`def double_points(p):` builds the machine.', '`return p * 2` sends `30` back out so `+ 5` gives `35`!'],
        oopsBody: 'If a function forgets `return`, Python secretly returns `None`! Adding `None + 5` crashes with TypeError.',
      }, {
        assignment: 'Finish `snack_cost(price, qty)`: return `price * qty` cleanly (no `print` needed inside!).',
        shortDocs: '### Anatomy of a Python Function\n```python\ndef machine_name(input1, input2):\n    answer = input1 + input2\n    return answer\n```',
        hints: ['Use `return price * qty`.', 'Make sure your line is indented 4 spaces.'],
        starter: 'def snack_cost(price, qty):\n    # Return total cost\n    return 0\n',
        solution: 'def snack_cost(price, qty):\n    return price * qty\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'snack_cost',
          run_cases: [
            { name: 'apples', sent: 'snack_cost(5, 3)', expected: '15', args: [5, 3] },
            { name: 'juice', sent: 'snack_cost(12, 2)', expected: '24', args: [12, 2] },
          ],
          submit_cases: [
            { name: 'zero_qty', sent: 'snack_cost(10, 0)', expected: '0', args: [10, 0] },
          ],
        },
      }),
      L('py-ch6-l2', 'Default Settings (Parameters)', 'Default Args', {
        ruleHeading: 'Rule 2: Give an input a friendly default value',
        ruleSummary: 'Write `def greet(name, badge="Star"):` so callers can skip `badge` when they want the default.',
        analogy: 'Like an ice-cream machine that assumes vanilla unless you ask for chocolate!',
        exampleTitle: 'Optional discount parameter',
        exampleCode: 'def apply_tip(amount, tip=2):\n    return amount + tip\n\nprint(apply_tip(10), apply_tip(10, 5))',
        exampleExpected: '12 15',
        walkthroughLines: ['`apply_tip(10)` uses default `tip=2` -> `12`.', '`apply_tip(10, 5)` overrides `tip` -> `15`.'],
        oopsBody: 'Parameters WITH defaults must always come AFTER parameters without defaults!',
      }, {
        assignment: 'Write `reward_points(base, bonus=10)`: return `base + bonus`.',
        hints: ['Signature should be `def reward_points(base, bonus=10):`.', 'Return `base + bonus`.'],
        starter: 'def reward_points(base, bonus=0):\n    return base\n',
        solution: 'def reward_points(base, bonus=10):\n    return base + bonus\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'reward_points',
          run_cases: [
            { name: 'default_bonus', sent: 'reward_points(25)', expected: '35', args: [25] },
            { name: 'custom_bonus', sent: 'reward_points(25, 20)', expected: '45', args: [25, 20] },
          ],
          submit_cases: [
            { name: 'zero_base', sent: 'reward_points(0)', expected: '10', args: [0] },
          ],
        },
      }),
      L('py-ch6-l3', 'Build One Helper From Another', 'Composing Helpers', {
        ruleHeading: 'Rule 3: Small functions can call each other cleanly',
        ruleSummary: 'Instead of giant code blocks, write small helper functions and combine them like LEGO bricks!',
        analogy: 'One helper adds tax, another applies a coupon, and your checkout function calls both.',
        exampleTitle: 'Shop total with coupon',
        exampleCode: 'def club_total(price, qty, coupon):\n    raw = price * qty\n    if raw <= coupon:\n        return 0\n    return raw - coupon',
        walkthroughLines: ['Compute raw total.', 'Prevent negative price if coupon is bigger than bill!'],
        oopsBody: 'Watch out when subtracting coupons: never let a shop bill become negative!',
      }, {
        assignment: 'Finish `checkout_total(price, qty, discount=0)`: calculate `price * qty - discount`, but never return less than `0`.',
        hints: ['Compute `total = price * qty - discount`.', 'Use `if total < 0: return 0` (or `max(0, total)`).'],
        starter: 'def checkout_total(price, qty, discount=0):\n    return 0\n',
        solution: 'def checkout_total(price, qty, discount=0):\n    total = price * qty - discount\n    return total if total > 0 else 0\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'checkout_total',
          run_cases: [
            { name: 'no_coupon', sent: 'checkout_total(10, 3)', expected: '30', args: [10, 3] },
            { name: 'with_coupon', sent: 'checkout_total(10, 3, 5)', expected: '25', args: [10, 3, 5] },
          ],
          submit_cases: [
            { name: 'huge_coupon', sent: 'checkout_total(5, 2, 50)', expected: '0', args: [5, 2, 50] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'What is the main difference between `print(x)` and `return x`?', options: ['No difference', '`return` sends `x` back for calculations; `print` only draws text', '`print` saves to disk', '`return` stops Python completely'], correctAnswer: '`return` sends `x` back for calculations; `print` only draws text', explanation: '`return` hands back the result to the caller so you can store or add it.' },
      { question: 'Where do default parameters like `bonus=5` belong?', options: ['Before required parameters', 'After required parameters', 'Inside return', 'At top of file only'], correctAnswer: 'After required parameters', explanation: 'Required parameters come first, optional parameters with `=` defaults come after.' },
      { question: 'What happens if a function has NO `return` statement?', options: ['It returns 0', 'It returns None', 'It crashes on call', 'It returns True'], correctAnswer: 'It returns None', explanation: 'Python functions without an explicit `return` hand back `None`.' },
    ],
    connection_map: 'Functions turn your code into neat LEGO blocks, and Build Milestone 2 is ready! Next chapter we line up items inside numbered locker shelves called **Lists**.',
    recall_questions: ['Why return values instead of printing inside math helpers?', 'What does `max(0, total)` prevent?'],
    identity_affirmation: 'You write clean, reusable Python functions with defaults and edge-case safety!',
    celebration_message: 'Functions + Build Milestone 2 unlocked!',
    folio_card: {
      slug: 'py-c6-functions',
      title: 'Functions, return & Defaults',
      category: 'Functions',
      summary_md: 'Build reusable helpers with `def fn(arg, opt=10):`, hand answers back via `return`, and guard edge cases.',
      code_snippet: 'def checkout(p, q, off=0):\n    return max(0, p * q - off)',
    },
  },

  // CHAPTER 7
  {
    chapter_number: 7,
    title: 'Numbered Shelves (Lists)',
    topic_tag: 'Lists',
    difficulty: 'BEGINNER',
    est_seconds: 1020,
    story_hook:
      'Pip picked up a Potion, a Map, and a Flashlight.\n\nInstead of making `item1`, `item2`, `item3` jars, Python puts everything onto ONE shelf in order: a **list** `[item1, item2, item3]`!',
    lessons: [
      L('py-ch7-l1', 'Shelf Indexes Start at 0', 'Lists & Indexing', {
        ruleHeading: 'Rule 1: `bag = ["apple", "coin"]` holds items in order from index 0',
        ruleSummary: '`bag[0]` grabs the FIRST item! `bag[-1]` grabs the LAST item! `len(bag)` tells how many items exist.',
        analogy: 'School lockers numbered `#0, #1, #2...` from left to right.',
        exampleTitle: 'Peek inside a snack bag',
        exampleCode: 'snacks = ["apple", "cookie", "juice"]\nprint(snacks[0], snacks[-1], len(snacks))',
        exampleExpected: 'apple juice 3',
        walkthroughLines: ['`snacks[0]` is `"apple"`.', '`snacks[-1]` steps to the last item (`"juice"`).', '`len(snacks)` is `3`.'],
        oopsBody: 'Careful! For a 3-item list, the last index is `2`, NOT `3`! Asking for `snacks[3]` raises **IndexError**.',
      }, {
        assignment: 'Finish `first_and_last(nums)`: if `nums` is empty return `0`, otherwise return `nums[0] + nums[-1]`.',
        shortDocs: '### List Toolkit\n- Create: `a = [10, 20, 30]`\n- First: `a[0]`, Last: `a[-1]`\n- Add at end: `a.append(40)`\n- Count: `len(a)`',
        visualizer: {
          title: 'Zero-Based Locker Shelf',
          frames: [
            { array: ['"apple"', '"cookie"', '"juice"'], highlight: [0], pointer_labels: { 'index 0': 0 }, caption: 'Index 0 holds the very first item: "apple".' },
            { array: ['"apple"', '"cookie"', '"juice"'], highlight: [2], pointer_labels: { 'index 2 / -1': 2 }, caption: 'Index 2 (also -1) holds the last item: "juice".' },
          ],
        },
        hints: ['Check `if not nums: return 0` first.', 'Return `nums[0] + nums[-1]`.'],
        starter: 'def first_and_last(nums):\n    return 0\n',
        solution: 'def first_and_last(nums):\n    if not nums:\n        return 0\n    return nums[0] + nums[-1]\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'first_and_last',
          run_cases: [
            { name: 'three', sent: 'first_and_last([4, 9, 6])', expected: '10', args: [[4, 9, 6]] },
            { name: 'one', sent: 'first_and_last([7])', expected: '14', args: [[7]] },
          ],
          submit_cases: [
            { name: 'empty', sent: 'first_and_last([])', expected: '0', args: [[]] },
          ],
        },
      }),
      L('py-ch7-l2', 'Walk Every Item on the Shelf', 'Looping Lists', {
        ruleHeading: 'Rule 2: `for item in items:` visits every item without needing index numbers!',
        ruleSummary: 'Python automatically hands you each item in order one by one.',
        analogy: 'Reading every name tag down a backpack checklist from top to bottom.',
        exampleTitle: 'Find highest score',
        exampleCode: 'def max_score(scores):\n    best = scores[0]\n    for s in scores:\n        if s > best:\n            best = s\n    return best',
        walkthroughLines: ['Start `best` at first score.', 'Replace `best` whenever a larger score appears.'],
        oopsBody: 'Remember to check empty lists first so `scores[0]` never crashes!',
      }, {
        assignment: 'Finish `sum_big(nums, min_val)`: add up only numbers in `nums` that are `>= min_val`.',
        hints: ['Start `total = 0`.', 'Loop `for n in nums:`, check `if n >= min_val:`, add `total += n`.'],
        starter: 'def sum_big(nums, min_val):\n    total = 0\n    return total\n',
        solution: 'def sum_big(nums, min_val):\n    total = 0\n    for n in nums:\n        if n >= min_val:\n            total += n\n    return total\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'sum_big',
          run_cases: [
            { name: 'filter_sum', sent: 'sum_big([3, 12, 5, 20], 10)', expected: '32', args: [[3, 12, 5, 20], 10] },
            { name: 'none_big', sent: 'sum_big([1, 2, 3], 10)', expected: '0', args: [[1, 2, 3], 10] },
          ],
          submit_cases: [
            { name: 'equal_edge', sent: 'sum_big([10, 10], 10)', expected: '20', args: [[10, 10], 10] },
          ],
        },
      }),
      L('py-ch7-l3', 'Clone Without Accidentally Changing Caller Data', 'Safe Copying', {
        ruleHeading: 'Rule 3: Copy lists with `list(items)` before changing them!',
        ruleSummary: 'Setting `b = a` points BOTH labels to the SAME shelf! Modifying `b` surprises `a` unless you copy with `list(a)` or `a.copy()`.',
        analogy: 'Photocopying a worksheet instead of letting two kids scribble on the only page!',
        exampleTitle: 'Add bonus without changing original',
        exampleCode: 'def with_bonus(items, extra):\n    copy = list(items)\n    copy.append(extra)\n    return copy',
        walkthroughLines: ['`list(items)` creates a brand-new shelf.', '`copy.append(extra)` only modifies the copy.'],
        oopsBody: 'Never assign `copy = items` when you plan to `.append()` or `.sort()`, or you accidentally change the caller list too!',
      }, {
        assignment: 'Finish `add_safe_item(bag, item)`: make a fresh copy of `bag`, append `item` ONLY if it is non-empty, and return the new list.',
        hints: ['Start with `out = list(bag)`.', 'If `item`: call `out.append(item)`.', 'Return `out`.'],
        starter: 'def add_safe_item(bag, item):\n    out = list(bag)\n    return out\n',
        solution: 'def add_safe_item(bag, item):\n    out = list(bag)\n    if item:\n        out.append(item)\n    return out\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'add_safe_item',
          run_cases: [
            { name: 'append_toy', sent: 'add_safe_item(["ball"], "yo-yo")', expected: '["ball", "yo-yo"]', args: [['ball'], 'yo-yo'] },
            { name: 'skip_empty', sent: 'add_safe_item(["ball"], "")', expected: '["ball"]', args: [['ball'], ''] },
          ],
          submit_cases: [
            { name: 'empty_bag', sent: 'add_safe_item([], "cap")', expected: '["cap"]', args: [[], 'cap'] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'What is `items[-1]` in `items = ["a", "b", "c"]`?', options: ['"a"', '"b"', '"c"', 'IndexError'], correctAnswer: '"c"', explanation: 'Index `-1` jumps straight to the last item in any non-empty Python list.' },
      { question: 'If `b = a` and you run `b.append(9)`, what happens to `a`?', options: ['`a` stays unchanged', '`a` ALSO has 9 because both share the same list', '`a` deletes everything', 'Python raises TypeError'], correctAnswer: '`a` ALSO has 9 because both share the same list', explanation: '`b = a` copies the label, not the shelf. Use `list(a)` to make a real copy!' },
      { question: 'What returns the item count of a list `bag`?', options: ['bag.size', 'len(bag)', 'count(bag)', 'bag.total()'], correctAnswer: 'len(bag)', explanation: 'Built-in `len()` works on lists, strings, dictionaries, and sets.' },
    ],
    connection_map: 'Lists organize ordered items cleanly! Next chapter unlocks neat string cleaning tricks (`.strip()`, `.split()`, slicing) for messy player names.',
    recall_questions: ['Why does index counting start at 0?', 'How do you copy a list safely?'],
    identity_affirmation: 'You know indexing, looping lists, and safe list copying!',
    celebration_message: 'Lists Mastered!',
    folio_card: {
      slug: 'py-c7-lists',
      title: 'Lists, Indexing & Safe Copy',
      category: 'Collections',
      summary_md: 'Index from `0` (or `-1` for end), loop via `for x in xs:`, and clone safely with `list(xs)`.',
      code_snippet: 'copy = list(bag)\ncopy.append("star")',
    },
  },

  // CHAPTER 8
  {
    chapter_number: 8,
    title: 'Fun Word Tricks (Strings & Slicing)',
    topic_tag: 'Strings',
    difficulty: 'BEGINNER',
    est_seconds: 960,
    story_hook:
      'Kids typed `"   pip   "` with extra spaces or `"ALEX"` in ALL CAPS on the arcade sign-in sheet.\n\nPython has built-in scissors and polish cloths for words: `.strip()`, `.lower()`, `.split()`, and `[start:end]` slicing!',
    lessons: [
      L('py-ch8-l1', 'Trim Spaces & Match Case', 'strip & lower', {
        ruleHeading: 'Rule 1: `.strip()` removes outer spaces; `.lower()` makes letters lowercase',
        ruleSummary: 'Strings never change in place, so chain them and save the cleaned word in a variable!',
        analogy: 'Like erasing messy pencil marks around the outside of a name card.',
        exampleTitle: 'Normalize messy player tag',
        exampleCode: 'raw = "  PyHero  "\nclean = raw.strip().lower()\nprint(clean)',
        exampleExpected: 'pyhero',
        walkthroughLines: ['`.strip()` peels outer spaces.', '`.lower()` switches `PyHero` to `pyhero`.'],
        oopsBody: 'Calling `raw.strip()` WITHOUT storing or returning it loses the cleaned result! Always capture `clean = raw.strip()`.',
      }, {
        assignment: 'Finish `clean_tag(tag)`: strip leading/trailing spaces and turn the first letter uppercase using `.strip().capitalize()`.',
        shortDocs: '### String Cleaning Trio\n- `s.strip()` -> removes outer spaces\n- `s.lower()` -> all lowercase\n- `s.capitalize()` -> First letter capital',
        hints: ['Write `return tag.strip().capitalize()`.'],
        starter: 'def clean_tag(tag):\n    return tag\n',
        solution: 'def clean_tag(tag):\n    return tag.strip().capitalize()\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'clean_tag',
          run_cases: [
            { name: 'spaces_caps', sent: 'clean_tag("  mAyA  ")', expected: 'Maya', args: ['  mAyA  '] },
            { name: 'already_clean', sent: 'clean_tag("leo")', expected: 'Leo', args: ['leo'] },
          ],
          submit_cases: [
            { name: 'empty', sent: 'clean_tag("   ")', expected: '', args: ['   '] },
          ],
        },
      }),
      L('py-ch8-l2', 'Slice Sub-Words With [start:stop]', 'Slicing', {
        ruleHeading: 'Rule 2: `word[start:stop]` cuts out a clean slice of letters',
        ruleSummary: '`word[:3]` grabs the first 3 letters (`0, 1, 2`). `word[::-1]` flips a word backwards!',
        analogy: 'Snipping just the middle 3 letters out of a paper word banner with scissors.',
        exampleTitle: 'Short nickname & palindrome clue',
        exampleCode: 'pet = "RoboPuppy"\nprint(pet[:4], pet[4:])',
        exampleExpected: 'Robo Puppy',
        walkthroughLines: ['`pet[:4]` takes indexes `0, 1, 2, 3` (`"Robo"`).', '`pet[4:]` takes index `4` to the end (`"Puppy"`).'],
        oopsBody: 'Slicing stops RIGHT BEFORE the `stop` index, just like `range()`!',
      }, {
        assignment: 'Finish `short_code(word)`: strip spaces, make it `.upper()`, and return only the first 3 letters.',
        hints: ['Write `return word.strip().upper()[:3]`.'],
        starter: 'def short_code(word):\n    return word\n',
        solution: 'def short_code(word):\n    return word.strip().upper()[:3]\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'short_code',
          run_cases: [
            { name: 'puppy', sent: 'short_code("  puppy ")', expected: 'PUP', args: ['  puppy '] },
            { name: 'short', sent: 'short_code("hi")', expected: 'HI', args: ['hi'] },
          ],
          submit_cases: [
            { name: 'dragon', sent: 'short_code("dragon")', expected: 'DRA', args: ['dragon'] },
          ],
        },
      }),
      L('py-ch8-l3', 'Split Sentences & Join Back', 'split & join', {
        ruleHeading: 'Rule 3: `.split()` chops a sentence into a list; `.join()` stitches lists back',
        ruleSummary: 'Use `.split()` to count words or read CSV tags like `"apple,banana,plum".split(",")`.',
        analogy: 'Snipping a sentence wherever there is a space so each word sits on its own card.',
        exampleTitle: 'Count clean words',
        exampleCode: 'def count_words(text):\n    return len(text.split())',
        walkthroughLines: ['`.split()` with no arguments neatly ignores extra spaces automatically!'],
        oopsBody: 'Use `.split()` (no args) for normal sentences so double spaces do not make blank `""` items!',
      }, {
        assignment: 'Finish `parse_score_tag(line)`: given `"Pip:45"`, split on `":"` and return the integer score (`45`).',
        hints: ['Use `parts = line.strip().split(":")`.', 'Return `int(parts[1])`.'],
        starter: 'def parse_score_tag(line):\n    return 0\n',
        solution: 'def parse_score_tag(line):\n    parts = line.strip().split(":")\n    return int(parts[1])\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'parse_score_tag',
          run_cases: [
            { name: 'pip_45', sent: 'parse_score_tag("Pip:45")', expected: '45', args: ['Pip:45'] },
            { name: 'spaces', sent: 'parse_score_tag("  Leo:120  ")', expected: '120', args: ['  Leo:120  '] },
          ],
          submit_cases: [
            { name: 'zero', sent: 'parse_score_tag("Sam:0")', expected: '0', args: ['Sam:0'] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'What does `"  hi ".strip()` return?', options: ['"hi"', '"  hi "', '"HI"', 'Error'], correctAnswer: '"hi"', explanation: '`.strip()` removes whitespace from both ends of a string.' },
      { question: 'What does `"arcade"[:3]` return?', options: ['"arc"', '"arca"', '"ade"', '"cad"'], correctAnswer: '"arc"', explanation: '`:3` slices characters at indexes `0, 1, 2`.' },
      { question: 'Why use `"a   b".split()` without arguments?', options: ['It collapses extra spaces cleanly into ["a", "b"]', 'It splits into characters', 'It erases letters', 'It sorts alphabetically'], correctAnswer: 'It collapses extra spaces cleanly into ["a", "b"]', explanation: 'Argument-free `.split()` skips extra spaces at ends or in the middle.' },
    ],
    connection_map: 'Next chapter introduces **Name-Tag Cubbies (Dictionaries)** so you can look up scores in one instant jump — AND builds Stage 3!',
    recall_questions: ['Why assign `s = s.strip()` instead of just calling `s.strip()`?', 'What does `word[::-1]` do?'],
    identity_affirmation: 'You slice, trim, and split messy text like a pro!',
    celebration_message: 'String Tricks Mastered!',
    folio_card: {
      slug: 'py-c8-strings',
      title: 'String Cleaning & Slicing',
      category: 'Strings',
      summary_md: 'Clean user input with `.strip().lower()`, cut slices with `s[0:3]`, and split text with `.split()`.',
      code_snippet: 'name, score = "Pip:45".split(":")\nprint(int(score))',
    },
  },

  // CHAPTER 9 (BUILD STAGE 3!)
  {
    chapter_number: 9,
    title: 'Name-Tag Cubbies (Dictionaries)',
    topic_tag: 'Dictionaries',
    difficulty: 'BEGINNER',
    est_seconds: 1080,
    project_stage_number: 3,
    story_hook:
      'Imagine hunting through 500 backpacks just to check Leo’s lunchbox!\n\nInstead, every backpack hangs on a **Name-Tag Cubby**: you look straight at `"Leo"` and grab his item immediately.\n\nIn Python, name-tag cubbies are **Dictionaries `{key: value}`** — and after this, we build Stage 3!',
    lessons: [
      L('py-ch9-l1', 'Look Up Values Safely With .get()', 'Dict Basics', {
        ruleHeading: 'Rule 1: `{key: value}` finds answers instantly by name',
        ruleSummary: 'Use `bag.get(name, 0)` instead of `bag[name]` when a name might not exist yet!',
        analogy: 'Checking your friend’s cubby by name: if they are absent today, `.get(name, 0)` kindly hands you `0` instead of crashing!',
        exampleTitle: 'Safe toy price lookup',
        exampleCode: 'prices = {"apple": 5, "cookie": 8}\nprint(prices.get("apple", 0), prices.get("pizza", 0))',
        exampleExpected: '5 0',
        walkthroughLines: ['`"apple"` exists -> returns `5`.', '`"pizza"` is missing -> returns fallback `0` safely!'],
        oopsBody: 'Asking `prices["pizza"]` directly crashes with **KeyError**! Use `.get(key, default)` to stay safe.',
      }, {
        assignment: 'Finish `get_price(menu, item)`: return the item price from `menu`, or `-1` if `item` is not on the menu.',
        shortDocs: '### Dictionary Cheat Sheet\n- Make dict: `d = {"apple": 5}`\n- Safe read: `d.get("apple", 0)`\n- Set/update: `d["apple"] = 6`',
        visualizer: {
          title: 'Name-Tag Cubbies vs Numbered Shelves',
          frames: [
            { array: ['"apple": 5', '"cookie": 8', '"juice": 10'], highlight: [1], pointer_labels: { 'key "cookie"': 1 }, caption: 'Jump straight to key "cookie" -> value 8!' },
          ],
        },
        hints: ['Write `return menu.get(item, -1)`.'],
        starter: 'def get_price(menu, item):\n    return -1\n',
        solution: 'def get_price(menu, item):\n    return menu.get(item, -1)\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'get_price',
          run_cases: [
            { name: 'found', sent: 'get_price({"apple": 5, "milk": 7}, "milk")', expected: '7', args: [{ apple: 5, milk: 7 }, 'milk'] },
            { name: 'missing', sent: 'get_price({"apple": 5}, "cake")', expected: '-1', args: [{ apple: 5 }, 'cake'] },
          ],
          submit_cases: [
            { name: 'empty_menu', sent: 'get_price({}, "apple")', expected: '-1', args: [{}, 'apple'] },
          ],
        },
      }),
      L('py-ch9-l2', 'Count Items With a Dictionary', 'Counting Pattern', {
        ruleHeading: 'Rule 2: `counts[item] = counts.get(item, 0) + 1` counts anything in one loop',
        ruleSummary: 'Start `counts = {}`. For every item, read its current count (default `0`), add `1`, and store it back!',
        analogy: 'Dropping tally stickers next to each fruit picture as you unload a grocery bag.',
        exampleTitle: 'Count snack drops',
        exampleCode: 'def count_treats(treats):\n    counts = {}\n    for t in treats:\n        counts[t] = counts.get(t, 0) + 1\n    return counts',
        walkthroughLines: ['First time seeing `"bone"` -> `0 + 1 = 1`.', 'Second time -> `1 + 1 = 2`.'],
        oopsBody: 'Without `.get(t, 0)`, writing `counts[t] += 1` crashes on the very first `"bone"`!',
      }, {
        assignment: 'Finish `count_item(drops, target)`: count every item using a dict and return how many times `target` appeared.',
        hints: ['Build `counts = {}` with `.get(x, 0) + 1`.', 'Return `counts.get(target, 0)`.'],
        starter: 'def count_item(drops, target):\n    counts = {}\n    return 0\n',
        solution: 'def count_item(drops, target):\n    counts = {}\n    for d in drops:\n        counts[d] = counts.get(d, 0) + 1\n    return counts.get(target, 0)\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'count_item',
          run_cases: [
            { name: 'coins', sent: 'count_item(["coin", "gem", "coin"], "coin")', expected: '2', args: [['coin', 'gem', 'coin'], 'coin'] },
            { name: 'missing', sent: 'count_item(["coin"], "star")', expected: '0', args: [['coin'], 'star'] },
          ],
          submit_cases: [
            { name: 'empty', sent: 'count_item([], "coin")', expected: '0', args: [[], 'coin'] },
          ],
        },
      }),
      L('py-ch9-l3', 'Add & Update Inventory Totals', 'Loops on Dicts', {
        ruleHeading: 'Rule 3: Loop over `d.items()` to inspect both keys and values',
        ruleSummary: '`for name, qty in bag.items():` gives you every key and value pair cleanly in one step.',
        analogy: 'Reading down your shop inventory sheet: item name on the left, quantity on the right.',
        exampleTitle: 'Compute bag bill',
        exampleCode: 'prices = {"apple": 5, "juice": 10}\nbag = {"apple": 2, "juice": 1}\ntotal = 0\nfor item, qty in bag.items():\n    total += prices.get(item, 0) * qty\nprint(total)',
        exampleExpected: '20',
        walkthroughLines: ['Loop `(item, qty)` pairs in `bag.items()`.', 'Look up each unit price safely and multiply by `qty`.'],
        oopsBody: 'Remember `.items()` has parentheses `()` at the end!',
      }, {
        assignment: 'Finish `cart_total(prices, cart)`: multiply each item quantity in `cart` by its price in `prices` and return total cost.',
        hints: ['Loop `for item, qty in cart.items():`.', 'Add `prices.get(item, 0) * qty` into `total`.'],
        starter: 'def cart_total(prices, cart):\n    total = 0\n    return total\n',
        solution: 'def cart_total(prices, cart):\n    total = 0\n    for item, qty in cart.items():\n        total += prices.get(item, 0) * qty\n    return total\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'cart_total',
          run_cases: [
            { name: 'two_items', sent: 'cart_total({"apple": 5, "milk": 10}, {"apple": 3, "milk": 1})', expected: '25', args: [{ apple: 5, milk: 10 }, { apple: 3, milk: 1 }] },
          ],
          submit_cases: [
            { name: 'unknown_ignored', sent: 'cart_total({"apple": 5}, {"apple": 2, "mystery": 4})', expected: '10', args: [{ apple: 5 }, { apple: 2, mystery: 4 }] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'What happens if you use `d["missing"]` instead of `d.get("missing", 0)`?', options: ['Returns 0', 'Raises a KeyError crash', 'Adds "missing" to the dict', 'Returns ""'], correctAnswer: 'Raises a KeyError crash', explanation: 'Bracket indexing expects the key to exist; `.get()` provides a safe default.' },
      { question: 'Which method loops over BOTH keys and values of a dictionary `d`?', options: ['d.pairs()', 'd.items()', 'd.both()', 'd.all()'], correctAnswer: 'd.items()', explanation: '`.items()` yields `(key, value)` pairs cleanly.' },
      { question: 'What line tallies `word` safely into `counts = {}`?', options: ['counts[word] += 1', 'counts[word] = counts.get(word, 0) + 1', 'counts.add(word)', 'counts.count(word)'], correctAnswer: 'counts[word] = counts.get(word, 0) + 1', explanation: '`.get(word, 0)` avoids crashing when `word` is counted for the first time.' },
    ],
    connection_map: 'Name-tag Dictionaries unlocked Build Milestone 3 (RoboPet Inventory Counter)! Next chapter explores **Sets** for lightning-fast duplicate removal.',
    recall_questions: ['Why prefer `.get(k, 0)` over `d[k]`?', 'How do you tally frequencies in a loop?'],
    identity_affirmation: 'You can build frequency maps and instant key lookups!',
    celebration_message: 'Dictionaries + Build Milestone 3 Complete!',
    folio_card: {
      slug: 'py-c9-dicts',
      title: 'Dictionaries & .get()',
      category: 'Collections',
      summary_md: 'Look up named keys safely via `d.get(k, 0)`, tally with `+ 1`, and loop `(k, v)` pairs using `d.items()`.',
      code_snippet: 'counts[k] = counts.get(k, 0) + 1',
    },
  },
];

export const PYTHON_BUILD_STAGES = [
  {
    stage_number: 1,
    title: 'RoboPet Gatekeeper & Greeting Banner',
    difficulty: 'easy',
    instructions: 'Write `greet_pet(pet_name, age)` returning `"Hello Pip! Ready at age 5!"` style text, plus `can_play(energy, asleep)` returning `True` ONLY when `not asleep and energy >= 10`.',
    code_example: 'def greet_pet(pet_name, age):\n    return f"Hello {pet_name}! Ready at age {age}!"',
    hints: ['Use an f-string in greet_pet.', 'Return `False` whenever `asleep` is True or `energy < 10`.'],
    test_command: 'stage_1',
    docker_test_image: 'python:3.13-slim',
    timeout_seconds: 30,
    expected_exit_code: 0,
    estimated_minutes: 10,
    starter_files: {
      'main.py': 'def greet_pet(pet_name, age):\n    return ""\n\ndef can_play(energy, asleep):\n    return False\n',
    },
    solution_files: {
      'main.py': 'def greet_pet(pet_name, age):\n    return f"Hello {pet_name}! Ready at age {age}!"\n\ndef can_play(energy, asleep):\n    return (not asleep) and energy >= 10\n',
    },
    evaluation: {
      mode: 'function_tests',
      language: 'python',
      entry_file: 'main.py',
      run_cases: [
        { name: 'greet_pip', sent: 'greet_pet("Pip", 5)', expected: 'Hello Pip! Ready at age 5!', call_expr: 'greet_pet("Pip", 5)' },
        { name: 'play_awake', sent: 'can_play(15, False)', expected: 'true', call_expr: 'can_play(15, False)' },
      ],
      submit_cases: [
        { name: 'play_asleep', sent: 'can_play(50, True)', expected: 'false', call_expr: 'can_play(50, True)' },
        { name: 'play_tired', sent: 'can_play(5, False)', expected: 'false', call_expr: 'can_play(5, False)' },
      ],
    },
  },
  {
    stage_number: 2,
    title: 'Snack Shop Coin Calculator',
    difficulty: 'easy',
    instructions: 'Build `bulk_cost(price, count, discount=0)`: calculate `price * count - discount` cleanly (never below `0`).',
    code_example: 'bulk_cost(10, 3, 5)  # -> 25',
    hints: ['Calculate raw total `price * count`.', 'Clamp to `0` if discount is bigger than total.'],
    test_command: 'stage_2',
    docker_test_image: 'python:3.13-slim',
    timeout_seconds: 30,
    expected_exit_code: 0,
    estimated_minutes: 12,
    starter_files: {
      'main.py': 'def bulk_cost(price, count, discount=0):\n    return 0\n',
    },
    solution_files: {
      'main.py': 'def bulk_cost(price, count, discount=0):\n    return max(0, price * count - discount)\n',
    },
    evaluation: {
      mode: 'function_tests',
      language: 'python',
      entry_file: 'main.py',
      fn_name: 'bulk_cost',
      run_cases: [
        { name: 'no_disc', sent: 'bulk_cost(8, 3)', expected: '24', args: [8, 3] },
        { name: 'with_disc', sent: 'bulk_cost(8, 3, 4)', expected: '20', args: [8, 3, 4] },
      ],
      submit_cases: [
        { name: 'clamp_zero', sent: 'bulk_cost(5, 1, 20)', expected: '0', args: [5, 1, 20] },
      ],
    },
  },
  {
    stage_number: 3,
    title: 'Inventory Bag Price Tally',
    difficulty: 'easy',
    instructions: 'Finish `bag_value(catalog, items)`: given a price dictionary `catalog` and a list of picked item names `items` (ignoring unknown items), return total coin value.',
    code_example: 'bag_value({"apple": 5}, ["apple", "apple"])  # -> 10',
    hints: ['Loop `for name in items:`.', 'Add `catalog.get(name, 0)` to `total`.'],
    test_command: 'stage_3',
    docker_test_image: 'python:3.13-slim',
    timeout_seconds: 30,
    expected_exit_code: 0,
    estimated_minutes: 15,
    starter_files: {
      'main.py': 'def bag_value(catalog, items):\n    return 0\n',
    },
    solution_files: {
      'main.py': 'def bag_value(catalog, items):\n    total = 0\n    for name in items:\n        total += catalog.get(name, 0)\n    return total\n',
    },
    evaluation: {
      mode: 'function_tests',
      language: 'python',
      entry_file: 'main.py',
      fn_name: 'bag_value',
      run_cases: [
        { name: 'bag_sum', sent: 'bag_value({"apple": 5, "bone": 12}, ["apple", "bone", "apple"])', expected: '22', args: [{ apple: 5, bone: 12 }, ['apple', 'bone', 'apple']] },
      ],
      submit_cases: [
        { name: 'unknown_skipped', sent: 'bag_value({"apple": 5}, ["rock", "apple"])', expected: '5', args: [{ apple: 5 }, ['rock', 'apple']] },
      ],
    },
  },
  {
    stage_number: 4,
    title: 'RoboPet Class With Energy Guard',
    difficulty: 'medium',
    instructions: 'Build `class RoboPet` with `name` and `energy` (default `10`). Give it `feed(boost)` returning updated `self.energy` (clamped at max `100`), and `safe_parse_boost(text)` converting text like `"15"` cleanly or returning `0` on bad text.',
    code_example: 'pet = RoboPet("Pip", 10)\npet.feed(5)  # -> 15',
    hints: ['Remember `def __init__(self, name, energy=10):`.', 'Use `try: ... except ValueError: return 0`.'],
    test_command: 'stage_4',
    docker_test_image: 'python:3.13-slim',
    timeout_seconds: 30,
    expected_exit_code: 0,
    estimated_minutes: 15,
    starter_files: {
      'main.py': 'class RoboPet:\n    def __init__(self, name, energy=10):\n        self.name = name\n        self.energy = energy\n\n    def feed(self, boost):\n        return self.energy\n\ndef safe_parse_boost(text):\n    return 0\n',
    },
    solution_files: {
      'main.py': 'class RoboPet:\n    def __init__(self, name, energy=10):\n        self.name = name\n        self.energy = energy\n\n    def feed(self, boost):\n        self.energy = min(100, self.energy + max(0, boost))\n        return self.energy\n\ndef safe_parse_boost(text):\n    try:\n        val = int(str(text).strip())\n        return val if val > 0 else 0\n    except ValueError:\n        return 0\n',
    },
    evaluation: {
      mode: 'function_tests',
      language: 'python',
      entry_file: 'main.py',
      run_cases: [
        { name: 'feed_clamp', sent: 'RoboPet("Pip", 95).feed(20)', expected: '100', call_expr: 'RoboPet("Pip", 95).feed(20)' },
        { name: 'parse_good', sent: 'safe_parse_boost(" 15 ")', expected: '15', call_expr: 'safe_parse_boost(" 15 ")' },
      ],
      submit_cases: [
        { name: 'parse_bad', sent: 'safe_parse_boost("oops")', expected: '0', call_expr: 'safe_parse_boost("oops")' },
      ],
    },
  },
  {
    stage_number: 5,
    title: 'RoboPet Mini Shop Checkout Engine',
    difficulty: 'medium',
    instructions: 'Combine everything into `process_shop_order(catalog, raw_items)`: parse `raw_items` strings like `"bone:2"` and `"badline"`, skip malformed entries safely, add up prices for known catalog items, and return the total integer bill!',
    code_example: 'process_shop_order({"bone": 10}, ["bone:2", "broken"])  # -> 20',
    hints: ['Split each entry on `:`; skip if not 2 parts.', 'Parse quantity safely with `try/except ValueError` and ignore `qty <= 0`.'],
    test_command: 'stage_5',
    docker_test_image: 'python:3.13-slim',
    timeout_seconds: 30,
    expected_exit_code: 0,
    estimated_minutes: 15,
    starter_files: {
      'main.py': 'def process_shop_order(catalog, raw_items):\n    return 0\n',
    },
    solution_files: {
      'main.py': 'def process_shop_order(catalog, raw_items):\n    total = 0\n    for entry in raw_items:\n        parts = str(entry).strip().split(":")\n        if len(parts) != 2:\n            continue\n        name = parts[0].strip()\n        try:\n            qty = int(parts[1].strip())\n        except ValueError:\n            continue\n        if qty > 0:\n            total += catalog.get(name, 0) * qty\n    return total\n',
    },
    evaluation: {
      mode: 'function_tests',
      language: 'python',
      entry_file: 'main.py',
      fn_name: 'process_shop_order',
      run_cases: [
        { name: 'valid_and_bad', sent: 'process_shop_order({"bone": 10, "ball": 5}, ["bone:2", "oops", "ball:abc", "ball:3"])', expected: '35', args: [{ bone: 10, ball: 5 }, ['bone:2', 'oops', 'ball:abc', 'ball:3']] },
      ],
      submit_cases: [
        { name: 'neg_qty_ignored', sent: 'process_shop_order({"bone": 10}, ["bone:-2", "bone:1"])', expected: '10', args: [{ bone: 10 }, ['bone:-2', 'bone:1']] },
      ],
    },
  },
];
