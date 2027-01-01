/**
 * Python Chapters 10–15 + 20 Judge-Verified Problems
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

export const PYTHON_CH_10_TO_15 = [
  // CHAPTER 10
  {
    chapter_number: 10,
    title: 'Unique Sticker Bags (Sets & Tuples)',
    topic_tag: 'Sets & Tuples',
    difficulty: 'BEGINNER',
    est_seconds: 960,
    story_hook:
      'Kids traded 200 duplicate stickers at recess, and now Pip just wants to know how many *different* stickers exist!\n\nA **set** automatically deletes duplicates, while a **tuple** `(x, y)` locks coordinates so nobody moves Pip’s secret treasure by accident.',
    lessons: [
      L('py-ch10-l1', 'Count Unique Items With set()', 'Sets', {
        ruleHeading: 'Rule 1: `set(items)` keeps one copy of each item cleanly',
        ruleSummary: 'Drop any list inside `set(...)` to wipe out repeats immediately. Use `len(set(items))` to count unique values!',
        analogy: 'Putting one sample of each sticker type into a sticker album—duplicates stay outside.',
        exampleTitle: 'Count unique badges',
        exampleCode: 'badges = ["star", "moon", "star", "sun"]\nunique = set(badges)\nprint(len(unique))',
        exampleExpected: '3',
        walkthroughLines: ['`"star"` appears twice in the list.', '`set(badges)` keeps 3 unique names.'],
        oopsBody: 'Use `set()` to make an empty set, NOT `{}` (Python uses `{}` for an empty dictionary!).',
      }, {
        assignment: 'Finish `count_unique(items)`: return how many different values sit inside `items`.',
        shortDocs: '### Set Power Tricks\n- Unique count: `len(set(items))`\n- Fast check: `if x in my_set:`\n- Subtract items: `set_a - set_b`',
        hints: ['Convert `items` with `set(items)`.', 'Return `len(set(items))`.'],
        starter: 'def count_unique(items):\n    return 0\n',
        solution: 'def count_unique(items):\n    return len(set(items))\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'count_unique',
          run_cases: [
            { name: 'with_dups', sent: 'count_unique([1, 2, 2, 3, 1])', expected: '3', args: [[1, 2, 2, 3, 1]] },
            { name: 'all_same', sent: 'count_unique(["a", "a"])', expected: '1', args: [['a', 'a']] },
          ],
          submit_cases: [
            { name: 'empty', sent: 'count_unique([])', expected: '0', args: [[]] },
          ],
        },
      }),
      L('py-ch10-l2', 'Find Items Missing or Blocked (Set Math)', 'Set Difference', {
        ruleHeading: 'Rule 2: Subtracting sets `a - b` removes blocked items fast',
        ruleSummary: '`allowed - banned` gives you everything in `allowed` that is NOT in `banned`.',
        analogy: 'Crossing guests who cancelled off your party list cleanly in one sweep.',
        exampleTitle: 'Keep allowed snacks only',
        exampleCode: 'snacks = {"apple", "candy", "nuts"}\nallergies = {"nuts"}\nsafe = snacks - allergies\nprint(sorted(safe))',
        exampleExpected: "['apple', 'candy']",
        walkthroughLines: ['Subtracting sets removes `"nuts"`.', '`sorted(safe)` turns it into a neat sorted list.'],
        oopsBody: 'Remember a set has no fixed order! Sort with `sorted(...)` whenever you return an ordered list.',
      }, {
        assignment: 'Finish `allowed_sorted(wanted, banned)`: return a sorted list of items in `wanted` that are NOT in `banned`.',
        hints: ['Write `safe = set(wanted) - set(banned)`.', 'Return `sorted(safe)`.'],
        starter: 'def allowed_sorted(wanted, banned):\n    return []\n',
        solution: 'def allowed_sorted(wanted, banned):\n    return sorted(set(wanted) - set(banned))\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'allowed_sorted',
          run_cases: [
            { name: 'filter_ban', sent: 'allowed_sorted(["bun", "gum", "apple"], ["gum"])', expected: '["apple", "bun"]', args: [['bun', 'gum', 'apple'], ['gum']] },
          ],
          submit_cases: [
            { name: 'all_banned', sent: 'allowed_sorted(["gum"], ["gum"])', expected: '[]', args: [['gum'], ['gum']] },
          ],
        },
      }),
      L('py-ch10-l3', 'Unpack Fixed Pairs (Tuples)', 'Tuples', {
        ruleHeading: 'Rule 3: A tuple `(x, y)` groups values that stay together',
        ruleSummary: 'Use `x, y = point` to unpack two values cleanly in one readable line.',
        analogy: 'A sealed postcard holding `(row, seat)` on your movie ticket.',
        exampleTitle: 'Move map point safely',
        exampleCode: 'def move_step(x, y, dx, dy):\n    return (x + dx, y + dy)',
        walkthroughLines: ['Moves `x` by `dx` and `y` by `dy`.', 'Returns a neat `(nx, ny)` pair (JSON prints `[nx, ny]`).'],
        oopsBody: 'You cannot do `point[0] = 5` on a tuple because tuples are locked! Create a new tuple instead.',
      }, {
        assignment: 'Finish `swap_pair(a, b)`: return `[b, a]` (swapped tuple `(b, a)`).',
        hints: ['Write `return (b, a)`.'],
        starter: 'def swap_pair(a, b):\n    return (a, b)\n',
        solution: 'def swap_pair(a, b):\n    return (b, a)\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'swap_pair',
          run_cases: [
            { name: 'ints', sent: 'swap_pair(1, 9)', expected: '[9, 1]', args: [1, 9] },
          ],
          submit_cases: [
            { name: 'same', sent: 'swap_pair(5, 5)', expected: '[5, 5]', args: [5, 5] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'How do you create a truly empty set in Python?', options: ['{}', 'set()', '[]', '()'], correctAnswer: 'set()', explanation: '`{}` creates an empty dictionary, while `set()` creates an empty set.' },
      { question: 'What does `set([1, 1, 2, 3, 3])` keep?', options: ['5 items', '3 unique items: {1, 2, 3}', 'Nothing', 'Raises error'], correctAnswer: '3 unique items: {1, 2, 3}', explanation: 'Sets store each distinct value only once.' },
      { question: 'Why use a tuple `(x, y)` instead of a list `[x, y]`?', options: ['To lock the pair so nobody edits parts accidentally', 'Because tuples hold 1000 items faster', 'Because tuples print in red', 'No difference'], correctAnswer: 'To lock the pair so nobody edits parts accidentally', explanation: 'Tuples are immutable (locked) records.' },
    ],
    connection_map: 'Sets & Tuples help you deduplicate and protect data. Next chapter puts **Safety Cushions (`try / except`)** around tricky user inputs!',
    recall_questions: ['Why does `{}` make a dict instead of a set?', 'What makes tuples immutable?'],
    identity_affirmation: 'You know how to clean duplicates with sets and lock pairs with tuples!',
    celebration_message: 'Sets & Tuples Mastered!',
    folio_card: { slug: 'py-c10-sets-tuples', title: 'Sets & Locked Tuples', category: 'Collections', summary_md: 'Count uniques with `set(xs)`, subtract sets cleanly (`a - b`), and lock fixed pairs with `(x, y)`.', code_snippet: 'unique_count = len(set(items))' },
  },

  // CHAPTER 11
  {
    chapter_number: 11,
    title: 'Oops Cushions (try / except)',
    topic_tag: 'Error Handling',
    difficulty: 'BEGINNER',
    est_seconds: 960,
    story_hook:
      'A silly player typed `"banana"` when RoboPet asked *"How many coins?"*\n\nWithout protection, `int("banana")` crashes the entire arcade!\n\nWith `try / except ValueError:`, Python catches the oops politely and keeps playing.',
    lessons: [
      L('py-ch11-l1', 'Catch Bad Number Text Safely', 'try / except', {
        ruleHeading: 'Rule 1: Put risky code inside `try:`, and rescue inside `except ValueError:`',
        ruleSummary: 'Python tries the `try:` block. If `ValueError` happens, Python jumps calmly into `except:` instead of crashing!',
        analogy: 'Putting a soft gym mat under a balance beam: if you wobble, you land softly and keep going!',
        exampleTitle: 'Safe text-to-number',
        exampleCode: 'def safe_int(text, fallback=0):\n    try:\n        return int(text)\n    except ValueError:\n        return fallback',
        walkthroughLines: ['If `text` is `"42"`, returns `42`.', 'If `text` is `"oops"`, returns `fallback` without crashing!'],
        oopsBody: 'Catch a specific error like `except ValueError:` instead of bare `except:` so you never accidentally hide unrelated typos!',
      }, {
        assignment: 'Finish `parse_age(text)`: convert `text` to an integer, returning `-1` if `text` is not a valid whole number.',
        shortDocs: '### Safety Mat Pattern\n```python\ntry:\n    num = int(raw)\nexcept ValueError:\n    num = -1\n```',
        hints: ['Strip `text` before `int(...)` or pass directly to `int(text)`.', 'Catch `except ValueError:` and return `-1`.'],
        starter: 'def parse_age(text):\n    return -1\n',
        solution: 'def parse_age(text):\n    try:\n        return int(str(text).strip())\n    except ValueError:\n        return -1\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'parse_age',
          run_cases: [
            { name: 'good', sent: 'parse_age("11")', expected: '11', args: ['11'] },
            { name: 'bad', sent: 'parse_age("hello")', expected: '-1', args: ['hello'] },
          ],
          submit_cases: [
            { name: 'spaced', sent: 'parse_age("  9  ")', expected: '9', args: ['  9  '] },
          ],
        },
      }),
      L('py-ch11-l2', 'Protect Divide-By-Zero', 'ZeroDivisionError', {
        ruleHeading: 'Rule 2: Guard `total // kids` before dividing by zero',
        ruleSummary: 'Check `if kids == 0:` OR catch `ZeroDivisionError` before splitting coins among zero players!',
        analogy: 'You cannot share 12 cookies fairly among 0 friends — check `friends <= 0` first!',
        exampleTitle: 'Safe pizza splitter',
        exampleCode: 'def share_coins(coins, friends):\n    if friends <= 0:\n        return 0\n    return coins // friends',
        walkthroughLines: ['Checks `friends <= 0` right at the top.', 'Safely divides integer share.'],
        oopsBody: 'Remember `/` gives decimals (`5.0`) while `//` gives whole integers (`5`)!',
      }, {
        assignment: 'Finish `safe_average(total, count)`: return `0` if `count <= 0`, else `total // count`.',
        hints: ['Check `if count <= 0: return 0`.', 'Return `total // count`.'],
        starter: 'def safe_average(total, count):\n    return 0\n',
        solution: 'def safe_average(total, count):\n    if count <= 0:\n        return 0\n    return total // count\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'safe_average',
          run_cases: [
            { name: 'normal', sent: 'safe_average(30, 5)', expected: '6', args: [30, 5] },
            { name: 'zero_div', sent: 'safe_average(30, 0)', expected: '0', args: [30, 0] },
          ],
          submit_cases: [
            { name: 'round_down', sent: 'safe_average(10, 3)', expected: '3', args: [10, 3] },
          ],
        },
      }),
      L('py-ch11-l3', 'Skip Bad Lines Inside a List', 'Row Isolation', {
        ruleHeading: 'Rule 3: One messy row should not ruin all the good rows',
        ruleSummary: 'Put `try / except ValueError:` INSIDE your `for` loop so only the bad row gets skipped.',
        analogy: 'Sorting apples into a basket: toss out one bruised apple and keep every fresh one!',
        exampleTitle: 'Sum good numbers in messy list',
        exampleCode: 'def sum_clean(items):\n    total = 0\n    for x in items:\n        try:\n            total += int(x)\n        except ValueError:\n            continue\n    return total',
        walkthroughLines: ['`continue` skips ONLY that broken item.', 'All valid integers still add up cleanly!'],
        oopsBody: 'If `try` wraps the OUTSIDE of the `for` loop, one bad string quits the entire list early!',
      }, {
        assignment: 'Finish `sum_valid_numbers(items)`: convert valid integers in `items` and add them up, skipping non-numeric strings cleanly.',
        hints: ['Put `try: total += int(x)` inside the `for` loop.', 'Catch `except ValueError:` and skip!'],
        starter: 'def sum_valid_numbers(items):\n    total = 0\n    return total\n',
        solution: 'def sum_valid_numbers(items):\n    total = 0\n    for x in items:\n        try:\n            total += int(x)\n        except ValueError:\n            continue\n    return total\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'sum_valid_numbers',
          run_cases: [
            { name: 'mixed', sent: 'sum_valid_numbers(["10", "oops", "5", "?"])', expected: '15', args: [['10', 'oops', '5', '?']] },
          ],
          submit_cases: [
            { name: 'all_bad', sent: 'sum_valid_numbers(["a", "b"])', expected: '0', args: [['a', 'b']] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'Why avoid a bare `except:` without an error type?', options: ['It can hide real bugs or typos by catching everything silently', 'Python bans except', 'It slows down math', 'It deletes files'], correctAnswer: 'It can hide real bugs or typos by catching everything silently', explanation: 'Catching specific errors like `ValueError` lets real bugs show clear clues.' },
      { question: 'Where should `try / except` go when parsing 10 lines from a file?', options: ['Inside the `for` loop per line', 'Before `def`', 'Only after `return`', 'Nowhere'], correctAnswer: 'Inside the `for` loop per line', explanation: 'Per-line protection lets valid rows succeed even when one row has a typo.' },
      { question: 'What error happens if you divide `10 // 0`?', options: ['ValueError', 'ZeroDivisionError', 'NameError', 'KeyError'], correctAnswer: 'ZeroDivisionError', explanation: 'Guard divisors with `if d == 0:` before dividing!' },
    ],
    connection_map: 'Your programs now handle user typos politely! Next we build custom **Object Blueprints (`class`)** AND complete Build Milestone 4!',
    recall_questions: ['Why put `try/except` inside loops for batches?', 'What happens on `int("abc")`?'],
    identity_affirmation: 'You shield your code against crashes politely and intentionally!',
    celebration_message: 'Error Handling Mastered!',
    folio_card: { slug: 'py-c11-try-except', title: 'Safe Error Handling (try / except)', category: 'Reliability', summary_md: 'Catch expected problems cleanly with `except ValueError:` and isolate bad items inside loops.', code_snippet: 'try:\n    val = int(text)\nexcept ValueError:\n    val = 0' },
  },

  // CHAPTER 12 (BUILD STAGE 4!)
  {
    chapter_number: 12,
    title: 'Pet Blueprints (Classes & Objects)',
    topic_tag: 'Classes',
    difficulty: 'INTERMEDIATE',
    est_seconds: 1080,
    project_stage_number: 4,
    story_hook:
      'Every RoboPet in our game has a name, energy points, and a `feed()` skill!\n\nA **class** is a cookie cutter blueprint, and every pet you create from it (`Pip`, `Milo`) is an **object**.\n\nLet us build Pet blueprints AND clear Build Milestone 4!',
    lessons: [
      L('py-ch12-l1', 'Create a Pet Class With __init__', 'Class & Object', {
        ruleHeading: 'Rule 1: `class Pet:` creates custom objects carrying both data and skills',
        ruleSummary: '`__init__(self, ...)` sets starting labels whenever you create a new Pet.',
        analogy: '`class Pet` is the trading-card template; `Pip = Pet("Pip", 10)` is your actual card!',
        exampleTitle: 'Pet greeting method',
        exampleCode: 'class Pet:\n    def __init__(self, name, hp):\n        self.name = name\n        self.hp = hp\n    def greet(self):\n        return f"Woof! I am {self.name}!"\n\nprint(Pet("Pip", 10).greet())',
        exampleExpected: 'Woof! I am Pip!',
        walkthroughLines: ['`self` refers to THIS specific pet object.', '`self.name` saves `name` inside that pet.'],
        oopsBody: 'Every method inside a class needs `self` as its VERY FIRST parameter inside parentheses!',
      }, {
        assignment: 'Finish `Hero`: store `self.name` and `self.coins`, and make `badge()` return `"<name>: <coins>"`.',
        shortDocs: '### Class Blueprint Basics\n- `class Name:` starts with a Capital letter\n- `def __init__(self, ...)` builds starting fields\n- Read fields with `self.field`',
        hints: ['Save `self.name = name` and `self.coins = coins`.', 'In `badge(self)` return `f"{self.name}: {self.coins}"`.'],
        starter: 'class Hero:\n    def __init__(self, name, coins):\n        pass\n\n    def badge(self):\n        return ""\n',
        solution: 'class Hero:\n    def __init__(self, name, coins):\n        self.name = name\n        self.coins = coins\n\n    def badge(self):\n        return f"{self.name}: {self.coins}"\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'Hero',
          run_cases: [
            { name: 'maya', sent: 'Hero("Maya", 25).badge()', expected: 'Maya: 25', call_expr: 'Hero("Maya", 25).badge()' },
          ],
          submit_cases: [
            { name: 'leo', sent: 'Hero("Leo", 0).badge()', expected: 'Leo: 0', call_expr: 'Hero("Leo", 0).badge()' },
          ],
        },
      }),
      L('py-ch12-l2', 'Methods That Update State Safely', 'Object Methods', {
        ruleHeading: 'Rule 2: Methods update `self` fields without letting numbers go bad',
        ruleSummary: 'Keep rules (like stopping coins from going below 0) right inside your class methods.',
        analogy: 'A piggy bank slot lets you drop coins in, or take some out ONLY if enough are inside!',
        exampleTitle: 'Safe coin bank class',
        exampleCode: 'class CoinJar:\n    def __init__(self, coins=0):\n        self.coins = coins\n    def spend(self, cost):\n        if cost > self.coins:\n            return False\n        self.coins -= cost\n        return True',
        walkthroughLines: ['Checks `cost > self.coins` before touching the balance.', 'Returns `True` on success, `False` when low!'],
        oopsBody: 'Remember `self.coins` instead of bare `coins` inside methods!',
      }, {
        assignment: 'Finish `EnergyMeter(energy=10)`: add `use(cost)` which subtracts `cost` and returns `True` if `cost <= self.energy`, else returns `False`.',
        hints: ['Check `if cost <= 0 or cost > self.energy: return False`.', 'Subtract `self.energy -= cost` and return `True`.'],
        starter: 'class EnergyMeter:\n    def __init__(self, energy=10):\n        self.energy = energy\n\n    def use(self, cost):\n        return False\n',
        solution: 'class EnergyMeter:\n    def __init__(self, energy=10):\n        self.energy = energy\n\n    def use(self, cost):\n        if cost <= 0 or cost > self.energy:\n            return False\n        self.energy -= cost\n        return True\n',
        evalSpec: {
          mode: 'function_tests',
          run_cases: [
            { name: 'enough', sent: 'EnergyMeter(10).use(4)', expected: 'true', call_expr: 'EnergyMeter(10).use(4)' },
            { name: 'too_much', sent: 'EnergyMeter(3).use(4)', expected: 'false', call_expr: 'EnergyMeter(3).use(4)' },
          ],
          submit_cases: [
            { name: 'exact', sent: 'EnergyMeter(5).use(5)', expected: 'true', call_expr: 'EnergyMeter(5).use(5)' },
          ],
        },
      }),
      L('py-ch12-l3', 'Build Teams With Objects in a List', 'Object Lists', {
        ruleHeading: 'Rule 3: Store objects in lists and read their attributes cleanly',
        ruleSummary: 'Just like numbers, objects fit right into lists and loops!',
        analogy: 'A class roster holding 10 `Hero` cards where you can add up everyone’s total score.',
        exampleTitle: 'Find strongest pet',
        exampleCode: 'class Player:\n    def __init__(self, name, score):\n        self.name = name\n        self.score = score',
        walkthroughLines: ['Loop over a list of `Player` objects and read `p.score` cleanly.'],
        oopsBody: 'Access fields with dot notation `p.score`, NOT `p["score"]`!',
      }, {
        assignment: 'Finish `top_scorer_name(scores)`: given a list of `(name, score)` tuples, return the `name` with the highest score (or `""` if empty).',
        hints: ['Check `if not scores: return ""`.', 'Track `best_name, best_score = scores[0]` and compare in a loop.'],
        starter: 'def top_scorer_name(scores):\n    return ""\n',
        solution: 'def top_scorer_name(scores):\n    if not scores:\n        return ""\n    best_name, best_score = scores[0]\n    for name, sc in scores:\n        if sc > best_score:\n            best_name, best_score = name, sc\n    return best_name\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'top_scorer_name',
          run_cases: [
            { name: 'winner', sent: 'top_scorer_name([["Ali", 12], ["Zoe", 40]])', expected: 'Zoe', args: [[['Ali', 12], ['Zoe', 40]]] },
          ],
          submit_cases: [
            { name: 'empty', sent: 'top_scorer_name([])', expected: '', args: [[]] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'What is `self` inside a class method?', options: ['A secret password', 'That specific object calling the method', 'A loop counter', 'A global library'], correctAnswer: 'That specific object calling the method', explanation: '`self` lets each created object keep its own separate fields like `self.name` and `self.energy`.' },
      { question: 'When does `__init__` run?', options: ['When you delete a file', 'Automatically whenever you create a new object like `Pet("Pip")`', 'Only inside quizzes', 'Never'], correctAnswer: 'Automatically whenever you create a new object like `Pet("Pip")`', explanation: '`__init__` sets up initial fields on every new instance.' },
      { question: 'How do you read the `score` field on an object `hero`?', options: ['hero->score', 'hero.score', 'hero[score]', 'score(hero)'], correctAnswer: 'hero.score', explanation: 'Python objects use dot notation (`object.field`).' },
    ],
    connection_map: 'You built custom `class` blueprints and cleared Build Milestone 4! Next we explore sleek **List Shortcuts & Sorting**!',
    recall_questions: ['Why does every class method put `self` first?', 'What is the difference between a `class` and an object?'],
    identity_affirmation: 'You understand Classes & Objects in clean everyday English!',
    celebration_message: 'Classes + Build Milestone 4 Complete!',
    folio_card: { slug: 'py-c12-classes', title: 'Classes, Objects & Methods', category: 'OOP', summary_md: 'Create templates with `class Name:`, initialize via `__init__(self, ...)`, and protect state in methods.', code_snippet: 'class Pet:\n    def __init__(self, name):\n        self.name = name' },
  },

  // CHAPTER 13
  {
    chapter_number: 13,
    title: 'Smart List Shortcuts (Comprehensions & Sorting)',
    topic_tag: 'List Shortcuts',
    difficulty: 'INTERMEDIATE',
    est_seconds: 960,
    story_hook:
      'Now that you know normal `for` loops, Python has a cool 1-line shortcut called a **List Comprehension**, plus `sorted()` to line up high scores neatly!',
    lessons: [
      L('py-ch13-l1', 'Transform Every Item in One Line', 'List Comprehensions', {
        ruleHeading: 'Rule 1: `[expr for x in items]` builds a fresh list cleanly',
        ruleSummary: 'Read it left-to-right: "give me `x * 2` for every `x` in `nums`."',
        analogy: 'Dropping 5 plain muffins onto an icing tray and getting 5 iced muffins in one sweep.',
        exampleTitle: 'Double every score',
        exampleCode: 'scores = [3, 5, 10]\ndoubled = [s * 2 for s in scores]\nprint(doubled)',
        exampleExpected: '[6, 10, 20]',
        walkthroughLines: ['Runs `s * 2` for each `s` without mutating `scores`.'],
        oopsBody: 'Only use a comprehension when it fits comfortably on one short line! Longer tasks belong in a normal `for` loop.',
      }, {
        assignment: 'Finish `add_bonus_all(scores, bonus)`: return a new list adding `bonus` to every score in `scores`.',
        shortDocs: '### Comprehension Pattern\n- Transform: `[x * 2 for x in xs]`\n- Filter: `[x for x in xs if x > 0]`',
        hints: ['Write `return [s + bonus for s in scores]`.'],
        starter: 'def add_bonus_all(scores, bonus):\n    return scores\n',
        solution: 'def add_bonus_all(scores, bonus):\n    return [s + bonus for s in scores]\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'add_bonus_all',
          run_cases: [
            { name: 'plus5', sent: 'add_bonus_all([10, 20], 5)', expected: '[15, 25]', args: [[10, 20], 5] },
          ],
          submit_cases: [
            { name: 'empty', sent: 'add_bonus_all([], 5)', expected: '[]', args: [[], 5] },
          ],
        },
      }),
      L('py-ch13-l2', 'Filter Only Passing Items', 'Filtered Comprehension', {
        ruleHeading: 'Rule 2: Add `if ...` at the end to keep only winners',
        ruleSummary: '`[n for n in nums if n >= 10]` builds a fresh list containing ONLY values `>= 10`.',
        analogy: 'Sorting coins through a sieve where only big gold coins stay on top!',
        exampleTitle: 'Keep passing grades',
        exampleCode: 'def passing(marks):\n    return [m for m in marks if m >= 60]',
        walkthroughLines: ['Checks `m >= 60` on every item and keeps matching items.'],
        oopsBody: 'Put `if` at the RIGHT end when filtering! Only move `if...else` to the left when replacing values.',
      }, {
        assignment: 'Finish `keep_positive(nums)`: return a new list with ONLY numbers `> 0`.',
        hints: ['Write `return [n for n in nums if n > 0]`.'],
        starter: 'def keep_positive(nums):\n    return []\n',
        solution: 'def keep_positive(nums):\n    return [n for n in nums if n > 0]\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'keep_positive',
          run_cases: [
            { name: 'mix', sent: 'keep_positive([-2, 0, 4, 9, -1])', expected: '[4, 9]', args: [[-2, 0, 4, 9, -1]] },
          ],
          submit_cases: [
            { name: 'none_pos', sent: 'keep_positive([-5, 0])', expected: '[]', args: [[-5, 0]] },
          ],
        },
      }),
      L('py-ch13-l3', 'Sort Scores Without Losing Your Original List', 'sorted()', {
        ruleHeading: 'Rule 3: `sorted(items, reverse=True)` creates a sorted copy cleanly',
        ruleSummary: '`sorted()` keeps your original list untouched and puts biggest-first when `reverse=True`.',
        analogy: 'Printing a neatly ranked leaderboard poster while leaving everyone’s desks where they are.',
        exampleTitle: 'Top 3 leaderboard scores',
        exampleCode: 'def top_three(scores):\n    return sorted(scores, reverse=True)[:3]',
        walkthroughLines: ['Sorts highest to lowest.', 'Slices `[:3]` for top 3!'],
        oopsBody: '`items.sort()` returns `None`! Use `sorted(items)` whenever you want the sorted list returned.',
      }, {
        assignment: 'Finish `sort_high_to_low(scores)`: return a sorted list from largest to smallest without changing the input.',
        hints: ['Write `return sorted(scores, reverse=True)`.'],
        starter: 'def sort_high_to_low(scores):\n    return scores\n',
        solution: 'def sort_high_to_low(scores):\n    return sorted(scores, reverse=True)\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'sort_high_to_low',
          run_cases: [
            { name: 'order', sent: 'sort_high_to_low([10, 50, 20])', expected: '[50, 20, 10]', args: [[10, 50, 20]] },
          ],
          submit_cases: [
            { name: 'single', sent: 'sort_high_to_low([7])', expected: '[7]', args: [[7]] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'What does `[x + 1 for x in [2, 4]]` produce?', options: ['[3, 5]', '[2, 4]', '6', 'Error'], correctAnswer: '[3, 5]', explanation: 'It adds `1` to each item and returns a brand-new list `[3, 5]`.' },
      { question: 'What does `items.sort()` return?', options: ['The sorted list', 'None (it modifies the list in place)', 'A dictionary', 'True'], correctAnswer: 'None (it modifies the list in place)', explanation: 'Use `sorted(items)` when you want a new sorted list back!' },
      { question: 'Which option keeps ONLY even numbers from `nums`?', options: ['[x for x in nums if x % 2 == 0]', '[x if x % 2 == 0 in nums]', '[even(nums)]', 'filter(nums)'], correctAnswer: '[x for x in nums if x % 2 == 0]', explanation: 'Filter conditions go cleanly at the end of a comprehension.' },
    ],
    connection_map: 'One chapter left before our RoboPet Mini Shop Finale! Next we learn **Self-Checks (`assert`) & Finding Tricky Bugs**.',
    recall_questions: ['Why use `sorted(xs)` instead of `xs.sort()` inside `return`?', 'Where does `if` go when filtering in a comprehension?'],
    identity_affirmation: 'You write crisp Python list transformations and clean rankings!',
    celebration_message: 'List Shortcuts Mastered!',
    folio_card: { slug: 'py-c13-comprehensions', title: 'List Shortcuts & sorted()', category: 'Pythonic Code', summary_md: 'Transform `[f(x) for x in xs]`, filter `[x for x in xs if ok]`, and rank with `sorted(xs, reverse=True)`.', code_snippet: 'top = sorted([x * 2 for x in nums if x > 0], reverse=True)' },
  },

  // CHAPTER 14
  {
    chapter_number: 14,
    title: 'Bug Detective (Self-Checks & Edge Cases)',
    topic_tag: 'Testing & Debugging',
    difficulty: 'INTERMEDIATE',
    est_seconds: 960,
    story_hook:
      'Good builders do NOT hope their code works — they **test tricky edges** first!\n\nWhat if a bag is empty `[]`, a score is `0`, or a word has extra spaces? Let us hunt off-by-one bugs and test like pros.',
    lessons: [
      L('py-ch14-l1', 'Spot Off-By-One Loop Bugs', 'Edge Case Hunt', {
        ruleHeading: 'Rule 1: Always test `0`, `1`, and empty `[]` on every helper',
        ruleSummary: 'An off-by-one bug forgets `<` vs `<=`, or stops 1 step too early in `range()`!',
        analogy: 'Counting fence posts vs gaps between posts: 3 gaps need 4 fence posts!',
        exampleTitle: 'Fix off-by-one square sum',
        exampleCode: 'def sum_squares(n):\n    total = 0\n    for i in range(1, n + 1):\n        total += i * i\n    return total',
        walkthroughLines: ['`range(1, n + 1)` ensures `n` itself IS included.'],
        oopsBody: '`range(n)` stops at `n - 1`! Check if your loop is supposed to include `n` or stop before it.',
      }, {
        assignment: 'Fix the buggy `inclusive_sum(a, b)` below so it adds EVERY integer from `a` up to and INCLUDING `b` (or `0` if `a > b`).',
        shortDocs: '### Top 3 Edge Cases to Check\n1. Empty list `[]` or empty string `""`\n2. Zero `0` or negative input\n3. Both endpoints included (`a` AND `b`)',
        hints: ['Change `range(a, b)` to `range(a, b + 1)`.', 'Guard `if a > b: return 0`.'],
        starter: '# BUG: this skips b when summing!\ndef inclusive_sum(a, b):\n    total = 0\n    for x in range(a, b):\n        total += x\n    return total\n',
        solution: 'def inclusive_sum(a, b):\n    if a > b:\n        return 0\n    total = 0\n    for x in range(a, b + 1):\n        total += x\n    return total\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'inclusive_sum',
          run_cases: [
            { name: 'one_to_five', sent: 'inclusive_sum(1, 5)', expected: '15', args: [1, 5] },
            { name: 'same_num', sent: 'inclusive_sum(4, 4)', expected: '4', args: [4, 4] },
          ],
          submit_cases: [
            { name: 'reversed_bounds', sent: 'inclusive_sum(6, 3)', expected: '0', args: [6, 3] },
          ],
        },
      }),
      L('py-ch14-l2', 'Write Quick Self-Tests With assert', 'assert Checks', {
        ruleHeading: 'Rule 2: `assert check` tests your function automatically in 1 line',
        ruleSummary: 'If the check is True, Python quietly passes! If False, Python tells you right away.',
        analogy: 'Like shaking a Lego tower gently to make sure no bricks fall off before display.',
        exampleTitle: 'Self-tested double helper',
        exampleCode: 'def double_n(n):\n    return n * 2\n\nassert double_n(4) == 8\nassert double_n(0) == 0\nprint("All tests passed!")',
        exampleExpected: 'All tests passed!',
        walkthroughLines: ['Both assertions are True.', 'Script prints `All tests passed!`.'],
        oopsBody: 'Write assertions for edge cases too (`0`, negatives, empty strings), not just one easy test!',
      }, {
        assignment: 'Fix `clamp_score(score)` so scores stay between `0` and `100` (inclusive), AND verify both `assert` lines print `"Tests passed!"`.',
        hints: ['If `score < 0: return 0`.', 'If `score > 100: return 100`.', 'Else return `score`.'],
        starter: 'def clamp_score(score):\n    return score\n\nprint("Tests passed!")\n',
        solution: 'def clamp_score(score):\n    if score < 0:\n        return 0\n    if score > 100:\n        return 100\n    return score\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'clamp_score',
          run_cases: [
            { name: 'low', sent: 'clamp_score(-5)', expected: '0', args: [-5] },
            { name: 'mid', sent: 'clamp_score(75)', expected: '75', args: [75] },
          ],
          submit_cases: [
            { name: 'high', sent: 'clamp_score(140)', expected: '100', args: [140] },
          ],
        },
      }),
      L('py-ch14-l3', 'Trace Values Before Guessing', 'Step Tracing', {
        ruleHeading: 'Rule 3: Fix logic order bugs by tracing 1 line at a time',
        ruleSummary: 'Never randomly swap lines! Trace what each variable holds after every single line.',
        analogy: 'Watching a slow-motion replay of a goal to see exactly where the pass missed.',
        exampleTitle: 'Find max diff cleanly',
        exampleCode: 'def score_span(scores):\n    if len(scores) < 2:\n        return 0\n    return max(scores) - min(scores)',
        walkthroughLines: ['Guards short lists `< 2`.', 'Computes biggest minus smallest!'],
        oopsBody: 'Remember `max([])` crashes on an empty list — always check length first!',
      }, {
        assignment: 'Finish `score_span(scores)`: return `max(scores) - min(scores)` for 2+ scores, or `0` if fewer than 2 scores.',
        hints: ['Write `if len(scores) < 2: return 0`.', 'Return `max(scores) - min(scores)`.'],
        starter: 'def score_span(scores):\n    return 0\n',
        solution: 'def score_span(scores):\n    if len(scores) < 2:\n        return 0\n    return max(scores) - min(scores)\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'score_span',
          run_cases: [
            { name: 'normal', sent: 'score_span([3, 10, 5])', expected: '7', args: [[3, 10, 5]] },
            { name: 'one', sent: 'score_span([9])', expected: '0', args: [[9]] },
          ],
          submit_cases: [
            { name: 'empty', sent: 'score_span([])', expected: '0', args: [[]] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'What is an off-by-one bug?', options: ['Stopping 1 step too early or 1 step too late in a loop/slice', 'Forgetting quotes', 'Using uppercase print', 'Dividing by 2'], correctAnswer: 'Stopping 1 step too early or 1 step too late in a loop/slice', explanation: 'Checking boundary values (`0`, `1`, `n`) catches off-by-one mistakes fast!' },
      { question: 'What happens if `assert 2 + 2 == 5` runs?', options: ['Prints 5', 'Raises AssertionError immediately so you spot the bug', 'Ignores it', 'Returns False'], correctAnswer: 'Raises AssertionError immediately so you spot the bug', explanation: '`assert` acts like an instant automatic alarm when a test fails.' },
      { question: 'What should you test first on a list function?', options: ['An empty list [] and 1-item list [x]', 'A 10,000-item list only', 'Nothing', 'A dictionary'], correctAnswer: 'An empty list [] and 1-item list [x]', explanation: 'Tiny boundary inputs reveal crashes like `nums[0]` immediately.' },
    ],
    connection_map: 'You hunt bugs calmly! Next is **Chapter 15: RoboPet Mini Shop Finale** — putting everything together PLUS Stage 5!',
    recall_questions: ['What does `assert` do when a test fails?', 'Name 2 boundary inputs for list helpers.'],
    identity_affirmation: 'You test edge cases and catch off-by-one bugs before users ever see them!',
    celebration_message: 'Debugging Skills Mastered!',
    folio_card: { slug: 'py-c14-testing-edges', title: 'Edge Cases & assert Checks', category: 'Quality', summary_md: 'Guard `[]`, `0`, and bounds first, and guard assumptions using `assert`.', code_snippet: 'assert clamp(-5) == 0\nassert clamp(150) == 100' },
  },

  // CHAPTER 15 (BUILD STAGE 5!)
  {
    chapter_number: 15,
    title: 'Grand Finale: RoboPet Mini Shop',
    topic_tag: 'Mini App Capstone',
    difficulty: 'INTERMEDIATE',
    est_seconds: 1200,
    project_stage_number: 5,
    story_hook:
      'Look how far you have come! You started with `print("Hello RoboPet!")`.\n\nToday you are combining **dictionaries, loops, text parsing, error shields, and clean helpers** into a real mini shop engine!\n\nComplete these 3 finale puzzles + Build Milestone 5 to graduate Python!',
    lessons: [
      L('py-ch15-l1', 'Parse Order Lines Safely', 'Receipt Parsing', {
        ruleHeading: 'Rule 1: Clean messy strings before converting numbers',
        ruleSummary: 'Split `"apple:3"` on `:`, strip whitespace, and catch bad numbers safely.',
        analogy: 'Checking every handwritten order slip carefully at a snack counter.',
        exampleTitle: 'Parse one item line',
        exampleCode: 'def parse_order_line(line):\n    parts = line.split(":")\n    if len(parts) != 2:\n        return None\n    return (parts[0].strip().lower(), int(parts[1].strip()))',
        walkthroughLines: ['Checks exactly 2 parts exist.', 'Cleans name and converts quantity.'],
        oopsBody: 'Watch out for `"apple:three"`! Wrap `int(...)` in `try/except ValueError` so bad slips do not crash.',
      }, {
        assignment: 'Finish `line_quantity(line)`: given `"apple:3"` return `3`, or `0` if invalid or non-positive.',
        shortDocs: '### Mini App Checklist\n1. Clean string inputs (`strip`, `lower`)\n2. Guard missing keys (`.get`)\n3. Guard bad numbers (`try/except`)',
        hints: ['Split on `:`; if `len != 2` return `0`.', 'Wrap `int(...)` in `try/except ValueError`; return `q if q > 0 else 0`.'],
        starter: 'def line_quantity(line):\n    return 0\n',
        solution: 'def line_quantity(line):\n    parts = str(line).split(":")\n    if len(parts) != 2:\n        return 0\n    try:\n        q = int(parts[1].strip())\n        return q if q > 0 else 0\n    except ValueError:\n        return 0\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'line_quantity',
          run_cases: [
            { name: 'ok', sent: 'line_quantity(" bone : 4 ")', expected: '4', args: [' bone : 4 '] },
            { name: 'bad_num', sent: 'line_quantity("bone:ten")', expected: '0', args: ['bone:ten'] },
          ],
          submit_cases: [
            { name: 'neg', sent: 'line_quantity("bone:-2")', expected: '0', args: ['bone:-2'] },
          ],
        },
      }),
      L('py-ch15-l2', 'Apply Loyalty Discounts Without Negative Bills', 'Shop Discount', {
        ruleHeading: 'Rule 2: Apply percentage or flat discounts cleanly',
        ruleSummary: 'Keep integer coin math clean and clamp final payable amounts at zero or above.',
        analogy: 'Capping coupons at the counter so the store never owes a customer negative coins!',
        exampleTitle: 'Apply VIP coupon',
        exampleCode: 'def final_bill(subtotal, coupon, is_vip):\n    total = subtotal - coupon\n    if is_vip:\n        total -= 5\n    return max(0, total)',
        walkthroughLines: ['Applies coupon and optional VIP bonus.', 'Never goes below `0`.'],
        oopsBody: 'Remember `max(0, total)` is your friend for money totals!',
      }, {
        assignment: 'Finish `shop_checkout(subtotal, coupon)`: subtract `coupon` from `subtotal` (min `0`). If `subtotal >= 50`, give an extra `5` coin bulk reward off too (still min `0`)!',
        hints: ['Check `if subtotal >= 50:` subtract extra `5`.', 'Return `max(0, total)`.'],
        starter: 'def shop_checkout(subtotal, coupon):\n    return 0\n',
        solution: 'def shop_checkout(subtotal, coupon):\n    total = subtotal - coupon\n    if subtotal >= 50:\n        total -= 5\n    return max(0, total)\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'shop_checkout',
          run_cases: [
            { name: 'bulk_bonus', sent: 'shop_checkout(60, 10)', expected: '45', args: [60, 10] },
            { name: 'small', sent: 'shop_checkout(20, 5)', expected: '15', args: [20, 5] },
          ],
          submit_cases: [
            { name: 'zero_floor', sent: 'shop_checkout(10, 50)', expected: '0', args: [10, 50] },
          ],
        },
      }),
      L('py-ch15-l3', 'Complete Mini Shop Report Helper', 'Complete Pipeline', {
        ruleHeading: 'Rule 3: Combine your helpers into one end-to-end pipeline',
        ruleSummary: 'Count items sold and sum revenue cleanly across a list of order entries.',
        analogy: 'Closing the snack stand register at sunset and counting every coin earned!',
        exampleTitle: 'Format receipt banner',
        exampleCode: 'def receipt_banner(customer, total):\n    return f"{customer.strip()}: {total} coins"',
        walkthroughLines: ['Cleans customer name and formats total cleanly.'],
        oopsBody: 'Watch exact spacing and colon characters in formatted reports!',
      }, {
        assignment: 'Finish `mini_shop_bill(menu, raw_orders)`: calculate total price across `"item:qty"` strings (skipping bad entries and unknown items) and return the integer sum.',
        hints: ['Loop `raw_orders`, split `:`, parse positive `int` safely.', 'Look up price via `menu.get(name, 0)` and multiply by `qty`.'],
        starter: 'def mini_shop_bill(menu, raw_orders):\n    return 0\n',
        solution: 'def mini_shop_bill(menu, raw_orders):\n    total = 0\n    for entry in raw_orders:\n        parts = str(entry).split(":")\n        if len(parts) != 2:\n            continue\n        name = parts[0].strip()\n        try:\n            qty = int(parts[1].strip())\n        except ValueError:\n            continue\n        if qty > 0:\n            total += menu.get(name, 0) * qty\n    return total\n',
        evalSpec: {
          mode: 'function_tests',
          fn_name: 'mini_shop_bill',
          run_cases: [
            { name: 'orders', sent: 'mini_shop_bill({"apple": 4, "toy": 10}, ["apple:2", "bad", "toy:1"])', expected: '18', args: [{ apple: 4, toy: 10 }, ['apple:2', 'bad', 'toy:1']] },
          ],
          submit_cases: [
            { name: 'all_empty', sent: 'mini_shop_bill({"apple": 4}, [])', expected: '0', args: [{ apple: 4 }, []] },
          ],
        },
      }),
    ],
    quiz_questions: [
      { question: 'What is the cleanest way to keep shop prices non-negative?', options: ['max(0, total)', 'total * -1', 'print(0)', 'Ignoring discounts'], correctAnswer: 'max(0, total)', explanation: '`max(0, total)` neatly ensures total never drops below 0.' },
      { question: 'Why combine small helper functions in a larger app?', options: ['Each helper stays simple, readable, and easy to test separately', 'Python only reads small files', 'Functions run slower together', 'Variables disappear'], correctAnswer: 'Each helper stays simple, readable, and easy to test separately', explanation: 'Small helpers make bugs easy to find and fix!' },
      { question: 'Which data structure maps item names directly to coin prices?', options: ['Dictionary {name: price}', 'Integer', 'Boolean', 'Comment'], correctAnswer: 'Dictionary {name: price}', explanation: 'Dictionaries provide instant key-value lookups like `menu.get("apple", 0)`.' },
    ],
    connection_map: 'You graduated the Python Class-5 -> Builder Path! Celebrate by completing Build Milestone 5 and tackling bonus coding puzzles!',
    recall_questions: ['Name 3 Python concepts you used together in `mini_shop_bill`.', 'How did you protect against bad input strings?'],
    identity_affirmation: 'You went from `print()` to building a tested, resilient RoboPet Mini Shop engine!',
    celebration_message: 'Python Path Graduate! Amazing work!',
    folio_card: { slug: 'py-c15-capstone', title: 'Mini App Engineering Pipeline', category: 'Capstone', summary_md: 'Parse messy inputs safely, look up prices via dicts, isolate bad lines, and compose clean helpers.', code_snippet: 'total += menu.get(item, 0) * qty' },
  },
];

/**
 * 20 Class-5 Friendly Cross-Language Verified Problems for Python
 * Every problem has verified starter + working solution in JS, Python, and Java (`judgeSolution`)
 */
function mkProb(chNum, title, topic, diff, desc, fnName, argsSig, jsStarter, jsSol, pyStarter, pySol, javaStarter, javaSol, tests, hints, comp = 'O(n)') {
  return {
    chapter_number: chNum,
    title,
    topic,
    difficulty: diff,
    description: `${desc}\n\n**Example:** See sample test cases in the editor.`,
    short_prompt: desc.split('\n')[0],
    hints,
    is_premium: false,
    time_complexity: comp,
    space_complexity: 'O(1)',
    starter_code: { javascript: jsStarter, python: pyStarter, java: javaStarter },
    solution_code: { javascript: jsSol, python: pySol, java: javaSol },
    test_cases: tests,
  };
}

export const PYTHON_PROBLEMS = [
  mkProb(1, 'RoboPet Double Coins', 'Printing & Math', 'easy', 'Return twice the number of collected coins (`coins * 2`).', 'doubleCoins', 'coins',
    'function doubleCoins(coins) {\n  return 0;\n}\n', 'function doubleCoins(coins) {\n  return coins * 2;\n}\n',
    'class Solution:\n    def doubleCoins(self, coins):\n        return 0\n', 'class Solution:\n    def doubleCoins(self, coins):\n        return coins * 2\n',
    'class Solution {\n    public int doubleCoins(int coins) {\n        return 0;\n    }\n}\n', 'class Solution {\n    public int doubleCoins(int coins) {\n        return coins * 2;\n    }\n}\n',
    [{ input: 'coins = 5', expected_output: '10', is_sample: true }, { input: 'coins = 12', expected_output: '24', is_sample: true }, { input: 'coins = 0', expected_output: '0', is_sample: false }, { input: 'coins = 100', expected_output: '200', is_sample: false }],
    ['Multiply `coins` by `2`.'], 'O(1)'),

  mkProb(1, 'Snack Pack Share', 'Printing & Math', 'easy', 'Given `slices` and `friends`, return how many slices are LEFT OVER after sharing equally.', 'leftoverSlices', 'slices, friends',
    'function leftoverSlices(slices, friends) {\n  return 0;\n}\n', 'function leftoverSlices(slices, friends) {\n  return slices % friends;\n}\n',
    'class Solution:\n    def leftoverSlices(self, slices, friends):\n        return 0\n', 'class Solution:\n    def leftoverSlices(self, slices, friends):\n        return slices % friends\n',
    'class Solution {\n    public int leftoverSlices(int slices, int friends) {\n        return 0;\n    }\n}\n', 'class Solution {\n    public int leftoverSlices(int slices, int friends) {\n        return slices % friends;\n    }\n}\n',
    [{ input: 'slices = 10, friends = 3', expected_output: '1', is_sample: true }, { input: 'slices = 12, friends = 4', expected_output: '0', is_sample: true }, { input: 'slices = 7, friends = 5', expected_output: '2', is_sample: false }, { input: 'slices = 25, friends = 6', expected_output: '1', is_sample: false }],
    ['Use the remainder `%` operator.'], 'O(1)'),

  mkProb(2, 'Piggy Bank Update', 'Variables', 'easy', 'Start with `saved` coins, add `gift`, subtract `spent`, and return the final balance.', 'piggyTotal', 'saved, gift, spent',
    'function piggyTotal(saved, gift, spent) {\n  return 0;\n}\n', 'function piggyTotal(saved, gift, spent) {\n  return saved + gift - spent;\n}\n',
    'class Solution:\n    def piggyTotal(self, saved, gift, spent):\n        return 0\n', 'class Solution:\n    def piggyTotal(self, saved, gift, spent):\n        return saved + gift - spent\n',
    'class Solution {\n    public int piggyTotal(int saved, int gift, int spent) {\n        return 0;\n    }\n}\n', 'class Solution {\n    public int piggyTotal(int saved, int gift, int spent) {\n        return saved + gift - spent;\n    }\n}\n',
    [{ input: 'saved = 20, gift = 15, spent = 5', expected_output: '30', is_sample: true }, { input: 'saved = 10, gift = 0, spent = 4', expected_output: '6', is_sample: true }, { input: 'saved = 50, gift = 25, spent = 75', expected_output: '0', is_sample: false }, { input: 'saved = 100, gift = 1, spent = 10', expected_output: '91', is_sample: false }],
    ['Compute `saved + gift - spent`.'], 'O(1)'),

  mkProb(2, 'Star Sticker Converter', 'Variables', 'easy', 'Each gold sticker equals `5` points and each silver equals `2`. Return total points.', 'stickerPoints', 'gold, silver',
    'function stickerPoints(gold, silver) {\n  return 0;\n}\n', 'function stickerPoints(gold, silver) {\n  return gold * 5 + silver * 2;\n}\n',
    'class Solution:\n    def stickerPoints(self, gold, silver):\n        return 0\n', 'class Solution:\n    def stickerPoints(self, gold, silver):\n        return gold * 5 + silver * 2\n',
    'class Solution {\n    public int stickerPoints(int gold, int silver) {\n        return 0;\n    }\n}\n', 'class Solution {\n    public int stickerPoints(int gold, int silver) {\n        return gold * 5 + silver * 2;\n    }\n}\n',
    [{ input: 'gold = 2, silver = 3', expected_output: '16', is_sample: true }, { input: 'gold = 0, silver = 4', expected_output: '8', is_sample: true }, { input: 'gold = 10, silver = 0', expected_output: '50', is_sample: false }, { input: 'gold = 1, silver = 1', expected_output: '7', is_sample: false }],
    ['Multiply `gold * 5` plus `silver * 2`.'], 'O(1)'),

  mkProb(4, 'Sum of First N Steps', 'For Loops', 'easy', 'Return the sum `1 + 2 + ... + n`. If `n <= 0`, return `0`.', 'sumSteps', 'n',
    'function sumSteps(n) {\n  return 0;\n}\n', 'function sumSteps(n) {\n  let t = 0;\n  for (let i = 1; i <= n; i++) t += i;\n  return t;\n}\n',
    'class Solution:\n    def sumSteps(self, n):\n        return 0\n', 'class Solution:\n    def sumSteps(self, n):\n        t = 0\n        for i in range(1, n + 1):\n            t += i\n        return t\n',
    'class Solution {\n    public int sumSteps(int n) {\n        return 0;\n    }\n}\n', 'class Solution {\n    public int sumSteps(int n) {\n        int t = 0;\n        for (int i = 1; i <= n; i++) t += i;\n        return t;\n    }\n}\n',
    [{ input: 'n = 4', expected_output: '10', is_sample: true }, { input: 'n = 1', expected_output: '1', is_sample: true }, { input: 'n = 0', expected_output: '0', is_sample: false }, { input: 'n = 10', expected_output: '55', is_sample: false }],
    ['Loop from `1` up to `n` inclusive.']),

  mkProb(4, 'Count Even Tickets', 'For Loops', 'easy', 'Count how many numbers between `1` and `n` (inclusive) are even.', 'countEvens', 'n',
    'function countEvens(n) {\n  return 0;\n}\n', 'function countEvens(n) {\n  let c = 0;\n  for (let i = 1; i <= n; i++) if (i % 2 === 0) c++;\n  return c;\n}\n',
    'class Solution:\n    def countEvens(self, n):\n        return 0\n', 'class Solution:\n    def countEvens(self, n):\n        return sum(1 for i in range(1, n + 1) if i % 2 == 0)\n',
    'class Solution {\n    public int countEvens(int n) {\n        return 0;\n    }\n}\n', 'class Solution {\n    public int countEvens(int n) {\n        int c = 0;\n        for (int i = 1; i <= n; i++) if (i % 2 == 0) c++;\n        return c;\n    }\n}\n',
    [{ input: 'n = 6', expected_output: '3', is_sample: true }, { input: 'n = 5', expected_output: '2', is_sample: true }, { input: 'n = 1', expected_output: '0', is_sample: false }, { input: 'n = 10', expected_output: '5', is_sample: false }],
    ['Check `i % 2 == 0`.']),

  mkProb(5, 'Rocket Battery Halves', 'While Loops', 'easy', 'Count how many times you can halve `power` (integer division by `2`) while `power > 1`.', 'halveSteps', 'power',
    'function halveSteps(power) {\n  return 0;\n}\n', 'function halveSteps(power) {\n  let s = 0;\n  while (power > 1) { power = Math.floor(power / 2); s++; }\n  return s;\n}\n',
    'class Solution:\n    def halveSteps(self, power):\n        return 0\n', 'class Solution:\n    def halveSteps(self, power):\n        s = 0\n        while power > 1:\n            power //= 2\n            s += 1\n        return s\n',
    'class Solution {\n    public int halveSteps(int power) {\n        return 0;\n    }\n}\n', 'class Solution {\n    public int halveSteps(int power) {\n        int s = 0;\n        while (power > 1) { power /= 2; s++; }\n        return s;\n    }\n}\n',
    [{ input: 'power = 8', expected_output: '3', is_sample: true }, { input: 'power = 1', expected_output: '0', is_sample: true }, { input: 'power = 16', expected_output: '4', is_sample: false }, { input: 'power = 5', expected_output: '2', is_sample: false }],
    ['Use `while power > 1:` and divide by 2 each turn.']),

  mkProb(5, 'Coins To Reach Goal', 'While Loops', 'easy', 'Start at `0` coins, earn `daily` per day. Return minimum days to have `>= goal` coins.', 'daysToGoal', 'goal, daily',
    'function daysToGoal(goal, daily) {\n  return 0;\n}\n', 'function daysToGoal(goal, daily) {\n  let sum = 0, d = 0;\n  while (sum < goal) { sum += daily; d++; }\n  return d;\n}\n',
    'class Solution:\n    def daysToGoal(self, goal, daily):\n        return 0\n', 'class Solution:\n    def daysToGoal(self, goal, daily):\n        s, d = 0, 0\n        while s < goal:\n            s += daily\n            d += 1\n        return d\n',
    'class Solution {\n    public int daysToGoal(int goal, int daily) {\n        return 0;\n    }\n}\n', 'class Solution {\n    public int daysToGoal(int goal, int daily) {\n        int s = 0, d = 0;\n        while (s < goal) { s += daily; d++; }\n        return d;\n    }\n}\n',
    [{ input: 'goal = 15, daily = 5', expected_output: '3', is_sample: true }, { input: 'goal = 16, daily = 5', expected_output: '4', is_sample: true }, { input: 'goal = 0, daily = 5', expected_output: '0', is_sample: false }, { input: 'goal = 25, daily = 10', expected_output: '3', is_sample: false }],
    ['Keep adding `daily` while `sum < goal`.']),

  mkProb(7, 'Find Biggest Snack Score', 'Lists', 'easy', 'Return the largest integer in non-empty list `nums`.', 'maxScore', 'nums',
    'function maxScore(nums) {\n  return 0;\n}\n', 'function maxScore(nums) {\n  let best = nums[0];\n  for (const x of nums) if (x > best) best = x;\n  return best;\n}\n',
    'class Solution:\n    def maxScore(self, nums):\n        return 0\n', 'class Solution:\n    def maxScore(self, nums):\n        return max(nums)\n',
    'class Solution {\n    public int maxScore(int[] nums) {\n        return 0;\n    }\n}\n', 'class Solution {\n    public int maxScore(int[] nums) {\n        int best = nums[0];\n        for (int x : nums) if (x > best) best = x;\n        return best;\n    }\n}\n',
    [{ input: 'nums = [4, 12, 9]', expected_output: '12', is_sample: true }, { input: 'nums = [-5, -1, -8]', expected_output: '-1', is_sample: true }, { input: 'nums = [42]', expected_output: '42', is_sample: false }, { input: 'nums = [1, 2, 3, 2]', expected_output: '3', is_sample: false }],
    ['Start `best` at `nums[0]`, not `0` (in case all values are negative)!']),

  mkProb(7, 'Count Target Toy', 'Lists', 'easy', 'Return how many times `target` appears inside list `nums`.', 'countTarget', 'nums, target',
    'function countTarget(nums, target) {\n  return 0;\n}\n', 'function countTarget(nums, target) {\n  let c = 0;\n  for (const x of nums) if (x === target) c++;\n  return c;\n}\n',
    'class Solution:\n    def countTarget(self, nums, target):\n        return 0\n', 'class Solution:\n    def countTarget(self, nums, target):\n        return sum(1 for x in nums if x == target)\n',
    'class Solution {\n    public int countTarget(int[] nums, int target) {\n        return 0;\n    }\n}\n', 'class Solution {\n    public int countTarget(int[] nums, int target) {\n        int c = 0;\n        for (int x : nums) if (x == target) c++;\n        return c;\n    }\n}\n',
    [{ input: 'nums = [2, 5, 2, 7, 2], target = 2', expected_output: '3', is_sample: true }, { input: 'nums = [1, 3, 4], target = 9', expected_output: '0', is_sample: true }, { input: 'nums = [], target = 1', expected_output: '0', is_sample: false }, { input: 'nums = [7, 7], target = 7', expected_output: '2', is_sample: false }],
    ['Walk every element and increase `count` when equal to `target`.']),

  mkProb(8, 'Count Vowels In Pet Name', 'Strings', 'easy', 'Return how many vowels (`a, e, i, o, u`, case-insensitive) sit inside `word`.', 'countVowels', 'word',
    'function countVowels(word) {\n  return 0;\n}\n', 'function countVowels(word) {\n  let c = 0;\n  for (const ch of word.toLowerCase()) if ("aeiou".includes(ch)) c++;\n  return c;\n}\n',
    'class Solution:\n    def countVowels(self, word):\n        return 0\n', 'class Solution:\n    def countVowels(self, word):\n        return sum(1 for ch in word.lower() if ch in "aeiou")\n',
    'class Solution {\n    public int countVowels(String word) {\n        return 0;\n    }\n}\n', 'class Solution {\n    public int countVowels(String word) {\n        int c = 0;\n        for (char ch : word.toLowerCase().toCharArray()) if ("aeiou".indexOf(ch) >= 0) c++;\n        return c;\n    }\n}\n',
    [{ input: 'word = "RoboPet"', expected_output: '3', is_sample: true }, { input: 'word = "Pip"', expected_output: '1', is_sample: true }, { input: 'word = "sky"', expected_output: '0', is_sample: false }, { input: 'word = "AEIOU"', expected_output: '5', is_sample: false }],
    ['Convert `word` to lowercase first!']),

  mkProb(8, 'Palindrome Pet Word', 'Strings', 'easy', 'Return `true` if `word` reads the same backwards after lowercasing, else `false`.', 'isMirrorWord', 'word',
    'function isMirrorWord(word) {\n  return false;\n}\n', 'function isMirrorWord(word) {\n  const s = word.toLowerCase();\n  return s === s.split("").reverse().join("");\n}\n',
    'class Solution:\n    def isMirrorWord(self, word):\n        return False\n', 'class Solution:\n    def isMirrorWord(self, word):\n        s = word.lower()\n        return s == s[::-1]\n',
    'class Solution {\n    public boolean isMirrorWord(String word) {\n        return false;\n    }\n}\n', 'class Solution {\n    public boolean isMirrorWord(String word) {\n        String s = word.toLowerCase();\n        return s.equals(new StringBuilder(s).reverse().toString());\n    }\n}\n',
    [{ input: 'word = "Pip"', expected_output: 'true', is_sample: true }, { input: 'word = "Robo"', expected_output: 'false', is_sample: true }, { input: 'word = "level"', expected_output: 'true', is_sample: false }, { input: 'word = "a"', expected_output: 'true', is_sample: false }],
    ['Lowercase `word` before comparing with its reversed copy.']),

  mkProb(10, 'Count Unique Numbers', 'Sets & Tuples', 'easy', 'Return how many distinct numbers appear in `nums`.', 'countUnique', 'nums',
    'function countUnique(nums) {\n  return 0;\n}\n', 'function countUnique(nums) {\n  return new Set(nums).size;\n}\n',
    'class Solution:\n    def countUnique(self, nums):\n        return 0\n', 'class Solution:\n    def countUnique(self, nums):\n        return len(set(nums))\n',
    'class Solution {\n    public int countUnique(int[] nums) {\n        return 0;\n    }\n}\n', 'class Solution {\n    public int countUnique(int[] nums) {\n        Set<Integer> s = new HashSet<>();\n        for (int n : nums) s.add(n);\n        return s.size();\n    }\n}\n',
    [{ input: 'nums = [1, 2, 2, 3, 1]', expected_output: '3', is_sample: true }, { input: 'nums = [5, 5, 5]', expected_output: '1', is_sample: true }, { input: 'nums = []', expected_output: '0', is_sample: false }, { input: 'nums = [9, 8, 7]', expected_output: '3', is_sample: false }],
    ['A Set removes duplicate items automatically.']),

  mkProb(10, 'Has Duplicate Drops', 'Sets & Tuples', 'easy', 'Return `true` if ANY number repeats inside `nums`, otherwise `false`.', 'hasRepeat', 'nums',
    'function hasRepeat(nums) {\n  return false;\n}\n', 'function hasRepeat(nums) {\n  return new Set(nums).size < nums.length;\n}\n',
    'class Solution:\n    def hasRepeat(self, nums):\n        return False\n', 'class Solution:\n    def hasRepeat(self, nums):\n        return len(set(nums)) < len(nums)\n',
    'class Solution {\n    public boolean hasRepeat(int[] nums) {\n        return false;\n    }\n}\n', 'class Solution {\n    public boolean hasRepeat(int[] nums) {\n        Set<Integer> s = new HashSet<>();\n        for (int n : nums) if (!s.add(n)) return true;\n        return false;\n    }\n}\n',
    [{ input: 'nums = [1, 3, 1]', expected_output: 'true', is_sample: true }, { input: 'nums = [1, 2, 3]', expected_output: 'false', is_sample: true }, { input: 'nums = []', expected_output: 'false', is_sample: false }, { input: 'nums = [8, 8]', expected_output: 'true', is_sample: false }],
    ['Compare `set` size with original list length!']),

  mkProb(11, 'Safe Average Per Kid', 'Error Handling', 'easy', 'Divide `total` coins by `kids` using whole-number division. If `kids <= 0`, return `0` safely.', 'safeShare', 'total, kids',
    'function safeShare(total, kids) {\n  return 0;\n}\n', 'function safeShare(total, kids) {\n  return kids <= 0 ? 0 : Math.floor(total / kids);\n}\n',
    'class Solution:\n    def safeShare(self, total, kids):\n        return 0\n', 'class Solution:\n    def safeShare(self, total, kids):\n        return 0 if kids <= 0 else total // kids\n',
    'class Solution {\n    public int safeShare(int total, int kids) {\n        return 0;\n    }\n}\n', 'class Solution {\n    public int safeShare(int total, int kids) {\n        return kids <= 0 ? 0 : total / kids;\n    }\n}\n',
    [{ input: 'total = 25, kids = 4', expected_output: '6', is_sample: true }, { input: 'total = 25, kids = 0', expected_output: '0', is_sample: true }, { input: 'total = 25, kids = -2', expected_output: '0', is_sample: false }, { input: 'total = 0, kids = 3', expected_output: '0', is_sample: false }],
    ['Check `kids <= 0` BEFORE dividing!'], 'O(1)'),

  mkProb(11, 'Count Strictly Positive Scores', 'Error Handling', 'easy', 'Return the sum of ONLY positive integers (`> 0`) in `scores`.', 'sumPositive', 'scores',
    'function sumPositive(scores) {\n  return 0;\n}\n', 'function sumPositive(scores) {\n  let s = 0;\n  for (const x of scores) if (x > 0) s += x;\n  return s;\n}\n',
    'class Solution:\n    def sumPositive(self, scores):\n        return 0\n', 'class Solution:\n    def sumPositive(self, scores):\n        return sum(x for x in scores if x > 0)\n',
    'class Solution {\n    public int sumPositive(int[] scores) {\n        return 0;\n    }\n}\n', 'class Solution {\n    public int sumPositive(int[] scores) {\n        int s = 0;\n        for (int x : scores) if (x > 0) s += x;\n        return s;\n    }\n}\n',
    [{ input: 'scores = [5, -3, 10, 0]', expected_output: '15', is_sample: true }, { input: 'scores = [-1, -2]', expected_output: '0', is_sample: true }, { input: 'scores = []', expected_output: '0', is_sample: false }, { input: 'scores = [7]', expected_output: '7', is_sample: false }],
    ['Ignore numbers `<= 0`.']),

  mkProb(13, 'Filter Numbers Above Limit', 'List Shortcuts', 'medium', 'Return a new list containing only elements from `nums` strictly greater than `limit` in order.', 'aboveLimit', 'nums, limit',
    'function aboveLimit(nums, limit) {\n  return [];\n}\n', 'function aboveLimit(nums, limit) {\n  return nums.filter((x) => x > limit);\n}\n',
    'class Solution:\n    def aboveLimit(self, nums, limit):\n        return []\n', 'class Solution:\n    def aboveLimit(self, nums, limit):\n        return [x for x in nums if x > limit]\n',
    'class Solution {\n    public int[] aboveLimit(int[] nums, int limit) {\n        return new int[0];\n    }\n}\n', 'class Solution {\n    public int[] aboveLimit(int[] nums, int limit) {\n        List<Integer> out = new ArrayList<>();\n        for (int x : nums) if (x > limit) out.add(x);\n        return out.stream().mapToInt(i -> i).toArray();\n    }\n}\n',
    [{ input: 'nums = [2, 11, 5, 18], limit = 10', expected_output: '[11, 18]', is_sample: true }, { input: 'nums = [1, 2], limit = 5', expected_output: '[]', is_sample: true }, { input: 'nums = [10, 20], limit = 10', expected_output: '[20]', is_sample: false }, { input: 'nums = [], limit = 0', expected_output: '[]', is_sample: false }],
    ['Keep strictly `x > limit`.']),

  mkProb(13, 'Second Largest Score', 'List Shortcuts', 'medium', 'Given `nums` with at least 2 distinct scores, return the SECOND largest value.', 'secondBest', 'nums',
    'function secondBest(nums) {\n  return 0;\n}\n', 'function secondBest(nums) {\n  const u = Array.from(new Set(nums)).sort((a, b) => b - a);\n  return u[1] ?? u[0] ?? 0;\n}\n',
    'class Solution:\n    def secondBest(self, nums):\n        return 0\n', 'class Solution:\n    def secondBest(self, nums):\n        u = sorted(set(nums), reverse=True)\n        return u[1]\n',
    'class Solution {\n    public int secondBest(int[] nums) {\n        return 0;\n    }\n}\n', 'class Solution {\n    public int secondBest(int[] nums) {\n        TreeSet<Integer> s = new TreeSet<>(Collections.reverseOrder());\n        for (int n : nums) s.add(n);\n        Iterator<Integer> it = s.iterator();\n        it.next();\n        return it.next();\n    }\n}\n',
    [{ input: 'nums = [10, 50, 20, 50]', expected_output: '20', is_sample: true }, { input: 'nums = [4, 9]', expected_output: '4', is_sample: true }, { input: 'nums = [1, 2, 3, 4]', expected_output: '3', is_sample: false }, { input: 'nums = [100, 99, 100]', expected_output: '99', is_sample: false }],
    ['Deduplicate scores first, then pick the 2nd biggest!'], 'O(n log n)'),

  mkProb(14, 'Clamp Range Bounds', 'Testing & Debugging', 'easy', 'Keep `val` inside `[low, high]`: return `low` if too small, `high` if too big, else `val`.', 'clampVal', 'val, low, high',
    'function clampVal(val, low, high) {\n  return val;\n}\n', 'function clampVal(val, low, high) {\n  return Math.max(low, Math.min(high, val));\n}\n',
    'class Solution:\n    def clampVal(self, val, low, high):\n        return val\n', 'class Solution:\n    def clampVal(self, val, low, high):\n        return max(low, min(high, val))\n',
    'class Solution {\n    public int clampVal(int val, int low, int high) {\n        return val;\n    }\n}\n', 'class Solution {\n    public int clampVal(int val, int low, int high) {\n        return Math.max(low, Math.min(high, val));\n    }\n}\n',
    [{ input: 'val = -3, low = 0, high = 10', expected_output: '0', is_sample: true }, { input: 'val = 15, low = 0, high = 10', expected_output: '10', is_sample: true }, { input: 'val = 7, low = 0, high = 10', expected_output: '7', is_sample: false }, { input: 'val = 0, low = 0, high = 10', expected_output: '0', is_sample: false }],
    ['Check `< low` and `> high`!'], 'O(1)'),

  mkProb(14, 'Check Sorted Order', 'Testing & Debugging', 'easy', 'Return `true` if every item in `nums` is greater than or equal to the previous one.', 'isSortedAsc', 'nums',
    'function isSortedAsc(nums) {\n  return true;\n}\n', 'function isSortedAsc(nums) {\n  for (let i = 1; i < nums.length; i++) if (nums[i] < nums[i - 1]) return false;\n  return true;\n}\n',
    'class Solution:\n    def isSortedAsc(self, nums):\n        return True\n', 'class Solution:\n    def isSortedAsc(self, nums):\n        return all(nums[i] >= nums[i - 1] for i in range(1, len(nums)))\n',
    'class Solution {\n    public boolean isSortedAsc(int[] nums) {\n        return true;\n    }\n}\n', 'class Solution {\n    public boolean isSortedAsc(int[] nums) {\n        for (int i = 1; i < nums.length; i++) if (nums[i] < nums[i - 1]) return false;\n        return true;\n    }\n}\n',
    [{ input: 'nums = [1, 3, 3, 9]', expected_output: 'true', is_sample: true }, { input: 'nums = [5, 2, 8]', expected_output: 'false', is_sample: true }, { input: 'nums = []', expected_output: 'true', is_sample: false }, { input: 'nums = [4]', expected_output: 'true', is_sample: false }],
    ['Compare `nums[i] < nums[i - 1]` starting at index 1.']),
];
