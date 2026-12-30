/**
 * Reusable, idempotent 15-module domain seeder for Forge Campus.
 * Talks exclusively through validated Campus API endpoints (plus minimal DB helpers
 * only for section assignment & baseline academic records when roster upload isn't run first).
 */

const CBCS_BANDS = [
  { grade: 'O', minPercent: 90, maxPercent: 100, gradePoint: 10, pass: true },
  { grade: 'A+', minPercent: 80, maxPercent: 89.99, gradePoint: 9, pass: true },
  { grade: 'A', minPercent: 70, maxPercent: 79.99, gradePoint: 8, pass: true },
  { grade: 'B+', minPercent: 60, maxPercent: 69.99, gradePoint: 7, pass: true },
  { grade: 'B', minPercent: 50, maxPercent: 59.99, gradePoint: 6, pass: true },
  { grade: 'C', minPercent: 40, maxPercent: 49.99, gradePoint: 5, pass: true },
  { grade: 'F', minPercent: 0, maxPercent: 39.99, gradePoint: 0, pass: false },
];

export async function seedFullCampusDomain({
  apiReq,
  db,
  orgId,
  orgSlug,
  users,
  notes = [],
  log = () => {},
}) {
  const must = (label, r) => {
    if (r.status < 200 || r.status >= 300) {
      throw new Error(`Seed failed [${label}]: HTTP ${r.status} ${JSON.stringify(r.json ?? r.text)}`);
    }
    return r.json;
  };
  const soft = (label, r) => {
    if (r.status < 200 || r.status >= 300) {
      notes.push(`${label}: HTTP ${r.status} ${JSON.stringify(r.json ?? r.text).slice(0, 180)}`);
      return null;
    }
    return r.json;
  };

  const owner = users.owner;
  const admin = users.admin || owner;
  const controller = users.exam_controller || admin;
  const faculty = users.faculty || owner;
  const faculty2 = users.faculty2 || faculty;
  const hod = users.hod || faculty;
  const evaluator1 = users.evaluator || faculty;
  const evaluator2 = users.evaluator2 || faculty2 || admin;
  const invigilator = users.invigilator || controller;
  const tpo = users.placement_officer || admin;
  const students = users.students || [];
  if (students.length < 2) {
    throw new Error('seedFullCampusDomain requires at least 2 demo students');
  }
  const stu1 = students[0];
  const stu2 = students[1];

  const now = Date.now();
  const isoAt = (deltaMs) => new Date(now + deltaMs).toISOString();

  // Ensure the demo college advertises `<name>@demo.forge.edu` so students in Forge Web
  // -> Settings -> College access can discover and send join requests to it immediately.
  await db.query(
    `update campus.organizations
        set email_domains = case
          when cardinality(email_domains) = 0 then array[$2::text]
          when not ($2::text = any(email_domains)) then email_domains || array[$2::text]
          else email_domains
        end
      where id = $1`,
    [orgId, `${orgSlug}.forge.edu`],
  );

  // ── W1: Institution Profile & Academic Structure ──────────────────────────
  soft(
    'w1-profile',
    await apiReq('PATCH', `/orgs/${orgId}/academic/profile`, owner, {
      address: 'Tech Park Campus Road, Bengaluru 560100',
      contactEmail: `registrar@${orgSlug}.forge.edu`,
      contactPhone: '+91-80-4100-2200',
      accreditationCode: 'NAAC-A++',
      affiliation: 'Visvesvaraya Technological University',
      academicInfo: {
        establishedYear: 2008,
        gradingSystem: '10-point CBCS CGPA',
        maxCreditsPerSemester: 26,
        website: `https://${orgSlug}.forge.edu`,
      },
    }),
  );

  const existingCampuses = soft('list-campuses', await apiReq('GET', `/orgs/${orgId}/academic/campuses`, owner)) ?? [];
  const mainCampus =
    existingCampuses.find((c) => c.code === 'MAIN') ??
    soft('create-campus-main', await apiReq('POST', `/orgs/${orgId}/academic/campuses`, owner, {
      name: 'Main Campus',
      code: 'MAIN',
      address: 'Academic Block A, Inner Ring Road',
    }));
  soft(
    'campus-north',
    existingCampuses.find((c) => c.code === 'NORTH')
      ? { status: 200, json: existingCampuses.find((c) => c.code === 'NORTH') }
      : await apiReq('POST', `/orgs/${orgId}/academic/campuses`, owner, {
          name: 'North Innovation Campus',
          code: 'NORTH',
          address: 'Research Annexe, North Wing',
        }),
  );

  const existingDepts = soft('list-depts', await apiReq('GET', `/orgs/${orgId}/academic/departments`, owner)) ?? [];
  const soeSchool =
    existingDepts.find((d) => d.code === 'SOE') ??
    soft('create-school', await apiReq('POST', `/orgs/${orgId}/academic/departments`, owner, {
      name: 'School of Engineering & Computing',
      code: 'SOE',
      kind: 'school',
      campusId: mainCampus?.id,
      deanUserId: users.principal?.id || owner.id,
    }));
  const deptCse =
    existingDepts.find((d) => d.code === 'CSE') ??
    must(
      'create-dept-cse',
      await apiReq('POST', `/orgs/${orgId}/academic/departments`, owner, {
        name: 'Computer Science & Engineering',
        code: 'CSE',
        kind: 'department',
        parentId: soeSchool?.id,
        campusId: mainCampus?.id,
        headUserId: hod.id,
      }),
    );
  const deptIt =
    existingDepts.find((d) => d.code === 'IT') ??
    soft('create-dept-it', await apiReq('POST', `/orgs/${orgId}/academic/departments`, owner, {
      name: 'Information Technology',
      code: 'IT',
      kind: 'department',
      parentId: soeSchool?.id,
      campusId: mainCampus?.id,
    }));

  const existingYears = soft('list-years', await apiReq('GET', `/orgs/${orgId}/academic/academic-years`, owner)) ?? [];
  const yearCurrent =
    existingYears.find((y) => y.name === '2026-27') ??
    soft('create-year-current', await apiReq('POST', `/orgs/${orgId}/academic/academic-years`, owner, {
      name: '2026-27',
      startsOn: '2026-07-01',
      endsOn: '2027-06-30',
      isCurrent: true,
    }));
  const yearPrev =
    existingYears.find((y) => y.name === '2025-26') ??
    soft('create-year-prev', await apiReq('POST', `/orgs/${orgId}/academic/academic-years`, owner, {
      name: '2025-26',
      startsOn: '2025-07-01',
      endsOn: '2026-06-30',
      isCurrent: false,
    }));

  const existingSems = soft('list-semesters', await apiReq('GET', `/orgs/${orgId}/academic/semesters`, owner)) ?? [];
  const sem5 =
    existingSems.find((s) => s.number === 5 && (!yearCurrent || s.academicYearId === yearCurrent.id)) ??
    (yearCurrent?.id
      ? soft('create-sem-5', await apiReq('POST', `/orgs/${orgId}/academic/semesters`, owner, {
          academicYearId: yearCurrent.id,
          label: 'Semester 5',
          number: 5,
          startsOn: '2026-07-15',
          endsOn: '2026-12-30',
        }))
      : null);
  if (yearCurrent?.id && !existingSems.some((s) => s.number === 6)) {
    soft(
      'create-sem-6',
      await apiReq('POST', `/orgs/${orgId}/academic/semesters`, owner, {
        academicYearId: yearCurrent.id,
        label: 'Semester 6',
        number: 6,
        startsOn: '2027-01-10',
        endsOn: '2027-06-15',
      }),
    );
  }

  const existingPrograms = soft('list-programs', await apiReq('GET', `/orgs/${orgId}/academic/programs`, owner)) ?? [];
  const progBtech =
    existingPrograms.find((p) => p.code === 'BTECH-CSE') ??
    soft('create-program', await apiReq('POST', `/orgs/${orgId}/academic/programs`, owner, {
      name: 'B.Tech Computer Science & Engineering',
      code: 'BTECH-CSE',
      departmentId: deptCse.id,
      durationYears: 4,
      totalSemesters: 8,
    }));

  const existingSubjects = soft('list-subjects', await apiReq('GET', `/orgs/${orgId}/academic/subjects`, owner)) ?? [];
  const subjDsa =
    existingSubjects.find((s) => s.code === 'CS301') ??
    soft('create-subj-cs301', await apiReq('POST', `/orgs/${orgId}/academic/subjects`, owner, {
      name: 'Data Structures & Algorithms',
      code: 'CS301',
      credits: 4,
      subjectType: 'theory',
      departmentId: deptCse.id,
    }));
  const subjDbms =
    existingSubjects.find((s) => s.code === 'CS302') ??
    soft('create-subj-cs302', await apiReq('POST', `/orgs/${orgId}/academic/subjects`, owner, {
      name: 'Database Management Systems',
      code: 'CS302',
      credits: 4,
      subjectType: 'lab',
      departmentId: deptCse.id,
    }));
  const subjOs =
    existingSubjects.find((s) => s.code === 'CS303') ??
    soft('create-subj-cs303', await apiReq('POST', `/orgs/${orgId}/academic/subjects`, owner, {
      name: 'Operating Systems',
      code: 'CS303',
      credits: 3,
      subjectType: 'theory',
      departmentId: deptCse.id,
    }));

  const existingMappings = soft('list-subj-sem', await apiReq('GET', `/orgs/${orgId}/academic/subject-semesters`, owner)) ?? [];
  if (progBtech?.id && subjDsa?.id && !existingMappings.some((m) => m.programId === progBtech.id && m.subjectId === subjDsa.id && m.semesterNumber === 5)) {
    soft(
      'map-subj-sem-cs301',
      await apiReq('POST', `/orgs/${orgId}/academic/subject-semesters`, owner, {
        programId: progBtech.id,
        subjectId: subjDsa.id,
        semesterNumber: 5,
      }),
    );
  }
  if (progBtech?.id && subjDbms?.id && !existingMappings.some((m) => m.programId === progBtech.id && m.subjectId === subjDbms.id && m.semesterNumber === 5)) {
    soft(
      'map-subj-sem-cs302',
      await apiReq('POST', `/orgs/${orgId}/academic/subject-semesters`, owner, {
        programId: progBtech.id,
        subjectId: subjDbms.id,
        semesterNumber: 5,
      }),
    );
  }

  const existingBatches = soft('list-batches', await apiReq('GET', `/orgs/${orgId}/batches`, owner)) ?? [];
  const batchMain =
    existingBatches.find((b) => b.name === 'CSE-2027-A') ??
    must(
      'create-batch-main',
      await apiReq('POST', `/orgs/${orgId}/academic/batches`, owner, {
        name: 'CSE-2027-A',
        departmentId: deptCse.id,
        academicYearId: yearCurrent?.id,
        academicYear: '2026-27',
        graduationYear: 2027,
        programId: progBtech?.id,
        currentSemester: 5,
        campusId: mainCampus?.id,
      }),
    );
  if (!existingBatches.some((b) => b.name === 'CSE-2026-Graduated')) {
    soft(
      'create-batch-alumni',
      await apiReq('POST', `/orgs/${orgId}/academic/batches`, owner, {
        name: 'CSE-2026-Graduated',
        departmentId: deptCse.id,
        academicYearId: yearPrev?.id,
        academicYear: '2025-26',
        graduationYear: 2026,
        programId: progBtech?.id,
        currentSemester: 8,
        campusId: mainCampus?.id,
      }),
    );
  }

  // Ensure sections A & B exist on batchMain
  const existingSections = batchMain.sections ?? [];
  let secA = existingSections.find((s) => s.name === 'A');
  let secB = existingSections.find((s) => s.name === 'B');
  if (!secA) {
    secA = soft('create-sec-a', await apiReq('POST', `/orgs/${orgId}/batches/${batchMain.id}/sections`, owner, { name: 'A' }));
  }
  if (!secB) {
    secB = soft('create-sec-b', await apiReq('POST', `/orgs/${orgId}/batches/${batchMain.id}/sections`, owner, { name: 'B' }));
  }

  // Attach students to batch_members + sections & realistic CGPA / backlogs in DB cleanly
  for (let i = 0; i < students.length; i++) {
    const st = students[i];
    const secId = (st.section === 'B' ? secB?.id : secA?.id) ?? secA?.id ?? null;
    await db.query(
      `insert into campus.batch_members (org_id, batch_id, user_id, section_id)
       values ($1, $2, $3, $4)
       on conflict (batch_id, user_id) do update set section_id = coalesce(excluded.section_id, campus.batch_members.section_id)`,
      [orgId, batchMain.id, st.id, secId],
    );
    await db.query(
      `update campus.org_memberships
          set department_id = $1,
              cgpa = coalesce($2, cgpa),
              active_backlogs = coalesce($3, active_backlogs),
              tenth_percent = coalesce($4, tenth_percent),
              twelfth_percent = coalesce($5, twelfth_percent)
        where org_id = $6 and user_id = $7`,
      [
        deptCse.id,
        st.cgpa ?? 8.2,
        st.backlogs ?? 0,
        st.tenth ?? 89.0,
        st.twelfth ?? 87.5,
        orgId,
        st.id,
      ],
    );
  }
  await db.query(
    `update campus.org_memberships set department_id = coalesce(department_id, $1) where org_id = $2`,
    [deptCse.id, orgId],
  );

  // Class group & faculty assignment
  const existingGroups = soft('list-class-groups', await apiReq('GET', `/orgs/${orgId}/academic/class-groups`, owner)) ?? [];
  if (!existingGroups.some((g) => g.name === 'CSE Honors Coding Track') && subjDsa?.id) {
    const cg = soft(
      'create-class-group',
      await apiReq('POST', `/orgs/${orgId}/academic/class-groups`, owner, {
        name: 'CSE Honors Coding Track',
        subjectId: subjDsa.id,
        semesterId: sem5?.id,
        batchId: batchMain.id,
      }),
    );
    if (cg?.id) {
      soft(
        'add-group-members',
        await apiReq('POST', `/orgs/${orgId}/academic/class-groups/${cg.id}/members`, owner, {
          userIds: students.slice(0, Math.min(4, students.length)).map((s) => s.id),
        }),
      );
    }
  }
  const existingFacAssigns = soft('list-fac-assign', await apiReq('GET', `/orgs/${orgId}/academic/faculty-assignments`, owner)) ?? [];
  if (!existingFacAssigns.some((fa) => fa.userId === faculty.id && fa.subjectId === subjDsa?.id) && subjDsa?.id) {
    soft(
      'assign-fac-cs301',
      await apiReq('POST', `/orgs/${orgId}/academic/faculty-assignments`, owner, {
        batchId: batchMain.id,
        userId: faculty.id,
        subjectId: subjDsa.id,
        semesterId: sem5?.id,
        roleLabel: 'Course Coordinator',
      }),
    );
  }
  if (!existingFacAssigns.some((fa) => fa.userId === faculty2.id && fa.subjectId === subjDbms?.id) && subjDbms?.id) {
    soft(
      'assign-fac-cs302',
      await apiReq('POST', `/orgs/${orgId}/academic/faculty-assignments`, owner, {
        batchId: batchMain.id,
        userId: faculty2.id,
        subjectId: subjDbms.id,
        semesterId: sem5?.id,
        roleLabel: 'Lab Instructor',
      }),
    );
  }

  log('W1 academic structure synced');

  // ── W2: Custom Roles & Scopes ────────────────────────────────────────────
  const existingCustomRoles = soft('list-custom-roles', await apiReq('GET', `/orgs/${orgId}/roles`, owner)) ?? [];
  if (!existingCustomRoles.some((r) => r.name === 'Lab Coordinator')) {
    soft(
      'create-custom-role',
      await apiReq('POST', `/orgs/${orgId}/roles`, owner, {
        name: 'Lab Coordinator',
        description: 'Faculty plus practical lab invigilation and attendance check-in.',
        permissions: ['assessments.invigilate'],
        parentBaseRole: 'faculty',
      }),
    );
  }
  const existingScopes = soft('list-scopes', await apiReq('GET', `/orgs/${orgId}/roles/scopes`, owner)) ?? [];
  if (hod.id !== owner.id && !existingScopes.some((s) => s.userId === hod.id && s.scopeId === deptCse.id)) {
    soft(
      'scope-hod',
      await apiReq('POST', `/orgs/${orgId}/roles/scopes`, owner, {
        userId: hod.id,
        scopeType: 'department',
        scopeId: deptCse.id,
      }),
    );
  }
  if (evaluator1.id !== owner.id && !existingScopes.some((s) => s.userId === evaluator1.id && s.scopeId === batchMain.id)) {
    soft(
      'scope-evaluator',
      await apiReq('POST', `/orgs/${orgId}/roles/scopes`, owner, {
        userId: evaluator1.id,
        scopeType: 'batch',
        scopeId: batchMain.id,
      }),
    );
  }

  log('W2 roles & scopes synced');

  // ── W3: Standalone Question Bank + Passages + Reviews ─────────────────────
  const qbGroupList = soft('list-qb-groups', await apiReq('GET', `/orgs/${orgId}/question-bank/groups`, faculty)) ?? [];
  const existingPassage = qbGroupList.find((g) => g.title === 'Graph Shortest-Path Case Study');
  const passageGroup =
    existingPassage ??
    soft(
      'create-qb-group',
      await apiReq('POST', `/orgs/${orgId}/question-bank/groups`, faculty, {
        title: 'Graph Shortest-Path Case Study',
        stimulus:
          'A college transport network contains 6 hostels connected by weighted one-way shuttle routes with positive travel times. Answer the following questions based on Dijkstra and BFS algorithms.',
      }),
    );

  const existingQbResp = soft('list-qb', await apiReq('GET', `/orgs/${orgId}/question-bank?pageSize=100`, faculty)) ?? { items: [] };
  const qbItems = existingQbResp.items ?? [];

  const ensureBankQuestion = async (spec, reviewAction = 'approve') => {
    const found = qbItems.find((x) => x.title === spec.title);
    if (found) return found;
    const created = soft(`qb-create-${spec.title}`, await apiReq('POST', `/orgs/${orgId}/question-bank`, faculty, spec));
    if (!created?.id) return null;
    if (reviewAction === 'submit' || reviewAction === 'approve') {
      soft(`qb-submit-${spec.title}`, await apiReq('POST', `/orgs/${orgId}/question-bank/${created.id}/submit-review`, faculty, {}));
    }
    if (reviewAction === 'approve') {
      soft(
        `qb-approve-${spec.title}`,
        await apiReq('POST', `/orgs/${orgId}/question-bank/${created.id}/review`, admin, {
          decision: 'approve',
          notes: 'Verified rubric, marks, and explanation.',
        }),
      );
    }
    return created;
  };

  const qBank1 = await ensureBankQuestion({
    title: 'Binary search complexity',
    type: 'mcq',
    body: 'What is the worst-case time complexity of binary search on a sorted array of n elements?',
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
    correct: [1],
    marks: 2,
    negativeMarks: 0.5,
    difficulty: 'easy',
    bloomLevel: 'understand',
    subjectId: subjDsa?.id,
    departmentId: deptCse.id,
    topic: 'Searching',
    unit: 'Unit 1',
    tags: ['algorithms', 'searching'],
    explanation: 'Each comparison halves the remaining search space.',
  });

  await ensureBankQuestion({
    title: 'Stable sorting algorithms',
    type: 'msq',
    body: 'Which of the following comparison-based sorting algorithms preserve the relative order of equal keys?',
    options: ['Merge sort', 'Quick sort', 'Insertion sort', 'Heap sort'],
    correct: [0, 2],
    marks: 3,
    difficulty: 'medium',
    bloomLevel: 'analyze',
    subjectId: subjDsa?.id,
    departmentId: deptCse.id,
    topic: 'Sorting',
    unit: 'Unit 2',
    tags: ['sorting', 'stability'],
    explanation: 'Merge sort and Insertion sort preserve equal-element relative order.',
  });

  await ensureBankQuestion({
    title: 'Tree edge count invariant',
    type: 'nat',
    body: 'How many edges does a connected acyclic graph (tree) with 12 vertices have?',
    natAnswer: 11,
    natTolerance: 0,
    marks: 2,
    difficulty: 'easy',
    bloomLevel: 'apply',
    subjectId: subjDsa?.id,
    departmentId: deptCse.id,
    topic: 'Graphs & Trees',
    unit: 'Unit 3',
    tags: ['trees', 'graphs'],
    explanation: 'Every tree on n vertices contains n - 1 edges.',
  });

  await ensureBankQuestion({
    title: 'Dijkstra negative weight limitation',
    type: 'tf',
    body: 'Standard Dijkstra shortest-path algorithm guarantees optimal shortest paths when edges can have negative weights.',
    answerTrue: false,
    marks: 1,
    negativeMarks: 0.25,
    difficulty: 'easy',
    bloomLevel: 'understand',
    questionGroupId: passageGroup?.id,
    subjectId: subjDsa?.id,
    departmentId: deptCse.id,
    topic: 'Graphs',
    unit: 'Unit 3',
    tags: ['dijkstra', 'graphs'],
    explanation: 'Bellman-Ford handles negative weights; greedy finalized distances fail if later negative edges appear.',
  });

  await ensureBankQuestion({
    title: 'Dijkstra data structure keyword',
    type: 'fib',
    body: 'The greedy step of Dijkstra selects the next unvisited vertex with minimum distance using a ____ queue.',
    acceptedAnswers: ['priority', 'min priority', 'min-heap'],
    caseSensitive: false,
    marks: 2,
    difficulty: 'medium',
    bloomLevel: 'remember',
    questionGroupId: passageGroup?.id,
    subjectId: subjDsa?.id,
    departmentId: deptCse.id,
    topic: 'Graphs',
    unit: 'Unit 3',
    tags: ['heaps', 'graphs'],
    explanation: 'A binary or Fibonacci min-priority queue gives O((V + E) log V) complexity.',
  });

  await ensureBankQuestion(
    {
      title: 'AVL vs Red-Black balancing trade-offs',
      type: 'descriptive',
      body: 'Compare AVL trees and Red-Black trees on lookup height bounds, insertion rotation count, and practical stdlib adoption.',
      rubric: '2 marks height bound; 2 marks amortized rotation frequency; 1 mark concrete library example.',
      maxWords: 250,
      marks: 5,
      difficulty: 'hard',
      bloomLevel: 'evaluate',
      subjectId: subjDsa?.id,
      departmentId: deptCse.id,
      topic: 'Balanced Trees',
      unit: 'Unit 4',
      tags: ['trees', 'bst'],
    },
    'submit',
  );

  await ensureBankQuestion(
    {
      title: 'Binary search complexity variant review',
      type: 'mcq',
      body: 'What is the worst case time complexity of binary search on a sorted array of n items?',
      options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
      correct: [1],
      marks: 2,
      difficulty: 'easy',
      bloomLevel: 'understand',
      subjectId: subjDsa?.id,
      departmentId: deptCse.id,
      topic: 'Searching',
      unit: 'Unit 1',
      tags: ['near-duplicate-demo'],
    },
    'draft',
  );

  if (qBank1?.id) {
    // Share Binary search question with IT department if present
    if (deptIt?.id) {
      soft(
        'qb-share-it',
        await apiReq('POST', `/orgs/${orgId}/question-bank/${qBank1.id}/shares`, owner, {
          departmentId: deptIt.id,
        }),
      );
    }
  }

  log('W3 question bank synced');

  // ── W4: Question Type Studio Specs & Parametric ───────────────────────────
  const existingSpecs = soft('list-qt-specs', await apiReq('GET', `/orgs/${orgId}/question-types/specs`, faculty))?.specs ?? [];
  if (!existingSpecs.some((s) => s.title === 'Python Loop Output Trace')) {
    soft(
      'create-spec-output',
      await apiReq('POST', `/orgs/${orgId}/question-types/specs`, faculty2, {
        createQuestion: {
          title: 'Python Loop Output Trace',
          body: 'Trace the loop output printed to stdout on one line.',
          marks: 6,
          difficulty: 'medium',
          topic: 'Loops & Stdout Trace',
        },
        extendedType: 'predict_output',
        definition: {
          prompt: 'What does this Python snippet print?',
          language: 'python',
          code: 'for i in range(3):\n    print(i, end=" ")',
          normalizeWhitespace: true,
          caseSensitive: true,
        },
        answerKey: {
          expectedOutputs: ['0 1 2'],
        },
      }),
    );
  }
  if (!existingSpecs.some((s) => s.title === 'Modular Arithmetic Parametric Grid')) {
    soft(
      'create-spec-regex-param',
      await apiReq('POST', `/orgs/${orgId}/question-types/specs`, faculty, {
        createQuestion: {
          title: 'Modular Arithmetic Parametric Grid',
          body: 'Compute the product expression parameterized per attempt seed.',
          marks: 4,
          difficulty: 'medium',
          topic: 'Regex & Discrete Math',
        },
        extendedType: 'regex',
        definition: { prompt: 'Match valid roll codes like CS23001', fullMatch: true },
        answerKey: {
          testCases: [
            { input: 'CS23001', shouldMatch: true, fullMatch: true },
            { input: '23001', shouldMatch: false, fullMatch: true },
          ],
        },
        parametricTemplate: {
          promptTemplate: 'Compute {{a}} * {{b}}',
          variables: [
            { name: 'a', kind: 'int', min: 3, max: 12 },
            { name: 'b', kind: 'int', min: 4, max: 15 },
          ],
          answerExpr: 'a * b',
        },
      }),
    );
  }

  log('W4 type studio synced');

  // ── W5 & W6: Tests, Templates, Assignments, Live & Completed Attempts ─────
  const existingTests = soft('list-tests', await apiReq('GET', `/orgs/${orgId}/tests`, faculty)) ?? [];

  const ensureTest = async (title, durationMinutes, questions) => {
    const found = existingTests.find((t) => t.title === title && t.source === 'college');
    if (found) {
      const detail = must(`get-test-${title}`, await apiReq('GET', `/orgs/${orgId}/tests/${found.id}`, faculty));
      return detail;
    }
    const created = must(
      `create-test-${title}`,
      await apiReq('POST', `/orgs/${orgId}/tests`, faculty, { title, durationMinutes }),
    );
    for (const q of questions) {
      must(`add-q-${title}`, await apiReq('POST', `/orgs/${orgId}/tests/${created.id}/questions`, faculty, q));
    }
    must(`publish-test-${title}`, await apiReq('PATCH', `/orgs/${orgId}/tests/${created.id}`, faculty, { published: true }));
    return must(`get-test-new-${title}`, await apiReq('GET', `/orgs/${orgId}/tests/${created.id}`, faculty));
  };

  const midSemTest = await ensureTest('CS301 Mid-Semester Assessment', 45, [
    {
      type: 'mcq',
      body: 'Which data structure follows Last-In First-Out (LIFO) order?',
      options: ['Queue', 'Stack', 'Heap', 'Trie'],
      correct: [1],
      marks: 2,
      negativeMarks: 0.5,
      topic: 'Linear Data Structures',
      difficulty: 'easy',
      explanation: 'Last-In First-Out defines stack operations (push/pop).',
    },
    {
      type: 'msq',
      body: 'Select all operations that run in O(1) expected time in a well-sized hash table.',
      options: ['Insert key', 'Lookup by key', 'Range sort all keys', 'Delete by key'],
      correct: [0, 1, 3],
      marks: 3,
      topic: 'Hashing',
      difficulty: 'medium',
      explanation: 'Hash tables do not maintain sorted order.',
    },
    {
      type: 'nat',
      body: 'How many edges does a tree with 8 vertices have?',
      natAnswer: 7,
      marks: 2,
      topic: 'Trees',
      difficulty: 'easy',
      explanation: 'n - 1 = 7 edges.',
    },
    {
      type: 'fib',
      body: 'The balanced BST property restricts every node balance factor magnitude to at most ____ in an AVL tree.',
      acceptedAnswers: ['1', 'one'],
      caseSensitive: false,
      marks: 2,
      topic: 'Balanced Trees',
      difficulty: 'medium',
    },
    {
      type: 'descriptive',
      body: 'Explain why height balancing matters in binary search trees and give one skewed-input example.',
      rubric: '2 marks worst-case O(n) skew explanation; 1 mark rotation/balancing mechanism.',
      maxWords: 200,
      marks: 5,
      topic: 'Balanced Trees',
      difficulty: 'medium',
    },
  ]);

  const sqlLiveTest = await ensureTest('CS302 SQL & Coding Practical', 60, [
    {
      type: 'mcq',
      body: 'Which SQL clause filters groups AFTER aggregation is computed?',
      options: ['WHERE', 'HAVING', 'ORDER BY', 'DISTINCT'],
      correct: [1],
      marks: 2,
      negativeMarks: 0.5,
      topic: 'SQL Aggregates',
      difficulty: 'easy',
    },
    {
      type: 'tf',
      body: 'A primary key column in PostgreSQL may contain NULL values.',
      answerTrue: false,
      marks: 2,
      negativeMarks: 0.5,
      topic: 'Relational Schema',
      difficulty: 'easy',
    },
    {
      type: 'nat',
      body: 'If Table R has 4 rows and Table S has 5 rows, how many rows are returned by R CROSS JOIN S?',
      natAnswer: 20,
      marks: 2,
      topic: 'Relational Algebra',
      difficulty: 'easy',
    },
    {
      type: 'descriptive',
      body: 'Briefly state why database normalization reduces update anomalies.',
      maxWords: 150,
      marks: 4,
      topic: 'Normalization',
      difficulty: 'medium',
    },
  ]);

  // Templates in Exam Builder
  const existingTemplates = soft('list-templates', await apiReq('GET', `/orgs/${orgId}/exam-builder/templates`, faculty)) ?? [];
  if (!existingTemplates.some((t) => t.name === 'Standard End-Semester Proctored Blueprint')) {
    soft(
      'create-eb-template',
      await apiReq('POST', `/orgs/${orgId}/exam-builder/templates`, faculty, {
        name: 'Standard End-Semester Proctored Blueprint',
        description: 'Strict navigation, randomized question order, after-close release, and proctoring enabled.',
        category: 'semester',
        subjectId: subjDsa?.id,
        departmentId: deptCse.id,
        visibility: 'org',
        changeNote: 'Initial approved blueprint',
        config: {
          preset: 'exam',
          navigationMode: 'free',
          allowBacktracking: true,
          resultRelease: 'manual',
          maxAttempts: 1,
        },
      }),
    );
  }

  // Assignments
  const existingAssigns = soft('list-assignments', await apiReq('GET', `/orgs/${orgId}/assignments`, admin)) ?? [];
  const findAssign = (t) => existingAssigns.find((a) => a.title === t);

  const completedTitle = 'CS301 Unit Test 1 (Released)';
  let completedAssign = findAssign(completedTitle);
  if (!completedAssign) {
    completedAssign = must(
      'create-assign-completed',
      await apiReq('POST', `/orgs/${orgId}/assignments`, admin, {
        batchId: batchMain.id,
        testId: midSemTest.id,
        title: completedTitle,
        instructions: 'Closed-book mid-unit test covering Stacks, Hashing, and Trees.',
        publish: true,
        opensAt: isoAt(-6 * 3600_000),
        closesAt: isoAt(3 * 3600_000),
        durationMinutes: 45,
        resultRelease: 'immediately',
        proctoring: { enabled: true, requireFullscreen: true, blockClipboard: true, warnFirst: true, maxViolations: 5 },
      }),
    );
    await db.query(
      `update campus.assignments
          set academic_year_id = $1, semester_id = $2, subject_id = $3, department_id = $4,
              assigned_faculty_id = $5, passing_marks = 6, exam_type = 'unit_test', preset = 'exam', exam_state = 'published'
        where id = $6`,
      [yearCurrent?.id ?? null, sem5?.id ?? null, subjDsa?.id ?? null, deptCse.id, faculty.id, completedAssign.id],
    );
  }

  const openTitle = 'CS302 SQL & Practical Live Exam';
  let openAssign = findAssign(openTitle);
  if (!openAssign) {
    openAssign = must(
      'create-assign-open',
      await apiReq('POST', `/orgs/${orgId}/assignments`, admin, {
        batchId: batchMain.id,
        testId: sqlLiveTest.id,
        title: openTitle,
        instructions: 'Complete all questions. Autosave runs every few seconds and on navigation.',
        publish: true,
        opensAt: isoAt(-60 * 60_000),
        closesAt: isoAt(5 * 3600_000),
        durationMinutes: 60,
        resultRelease: 'immediately',
        proctoring: { enabled: true, requireFullscreen: true, blockClipboard: true, warnFirst: true, maxViolations: 5 },
      }),
    );
    await db.query(
      `update campus.assignments
          set academic_year_id = $1, semester_id = $2, subject_id = $3, department_id = $4,
              assigned_faculty_id = $5, passing_marks = 4, exam_type = 'practical', preset = 'lab', exam_state = 'active'
        where id = $6`,
      [yearCurrent?.id ?? null, sem5?.id ?? null, subjDbms?.id ?? null, deptCse.id, faculty2.id, openAssign.id],
    );
  }

  const upcomingTitle = 'Placement Mock 2027 (Scheduled)';
  let upcomingAssign = findAssign(upcomingTitle);
  if (!upcomingAssign) {
    const built = soft(
      'create-eb-upcoming',
      await apiReq('POST', `/orgs/${orgId}/exam-builder/exams`, admin, {
        title: upcomingTitle,
        description: 'Multi-section mock placement assessment modeled on product company hiring rounds.',
        preset: 'placement',
        examType: 'placement_mock',
        testId: midSemTest.id,
        batchId: batchMain.id,
        academicYearId: yearCurrent?.id,
        semesterId: sem5?.id,
        subjectId: subjDsa?.id,
        departmentId: deptCse.id,
        assignedFacultyId: tpo.id,
        opensAt: isoAt(3 * 86400_000),
        closesAt: isoAt(5 * 86400_000),
        durationMinutes: 45,
        passingMarks: 6,
        eligibility: { minCgpa: 6.5, maxBacklogs: 1 },
      }),
    );
    upcomingAssign = built;
    if (built?.id) {
      soft(
        'eb-review-upcoming',
        await apiReq('POST', `/orgs/${orgId}/exam-builder/exams/${built.id}/state`, admin, {
          state: 'in_review',
          reason: 'Submitting placement mock schedule for controller approval',
        }),
      );
      soft(
        'eb-publish-upcoming',
        await apiReq('POST', `/orgs/${orgId}/exam-builder/exams/${built.id}/state`, controller, {
          state: 'published',
          reason: 'Approved for next week placement training window',
        }),
      );
    }
  }

  // Seed submitted attempts on completedAssign for students[1..N-1] (keeping stu1 fresh OR keeping stu2..stuN submitted)
  const existingAtts = (
    await db.query(
      `select id, user_id, status from public.test_attempts where org_id = $1 and assignment_id = $2`,
      [orgId, completedAssign.id],
    )
  ).rows;

  const submittedAttempts = [];
  const sampleDescriptiveTexts = [
    'Balancing guarantees O(log n) worst-case tree height; inserting sorted integers 1,2,3,4,5 into an unbalanced BST creates a linked list of depth O(n).',
    'AVL or Red-Black rotations keep height logarithmic; sorted insertions otherwise skew right to linear depth.',
    'Trees with balanced subtrees maintain fast search times.',
    'Balanced BST avoids O(n) worst case on sorted input sequences using rotations.',
    'Balancing guarantees O(log n) height so lookups avoid linear skew on sorted keys 1,2,3,4,5.', // intentionally similar to #1 for similarity demo
    'Without balancing, sorted keys turn search into linear scan.',
  ];

  // Ensure stu2 through students[min(len-1, 6)] complete completedAssign via genuine API start/answer/submit flow!
  const submitCandidates = students.slice(1, Math.min(students.length, 7));
  for (let idx = 0; idx < submitCandidates.length; idx++) {
    const st = submitCandidates[idx];
    const prior = existingAtts.find((a) => a.user_id === st.id);
    if (prior) {
      submittedAttempts.push({ student: st, attemptId: prior.id, qMap: {} });
      continue;
    }
    const devHeaders = { 'X-Device-Id': `${String(idx + 2).repeat(64)}`.slice(0, 64) };
    const startRes = must(
      `start-${st.email}`,
      await apiReq('POST', `/my/assignments/${completedAssign.id}/start`, st, { consent: { rules: ['Full screen', 'No copy or paste'], webcam: false } }, devHeaders),
    );
    const attId = startRes.attemptId;
    const isTopper = idx === 0;
    const isWeak = idx >= 3;
    let descQId = null;

    for (const q of startRes.questions || []) {
      if (q.type === 'mcq' && q.options?.[1]) {
        const pick = isWeak && q.options[0] ? q.options[0].id : q.options[1].id;
        await apiReq('PUT', `/my/attempts/${attId}/answers/${q.id}`, st, { selectedOptions: [pick] }, devHeaders);
      } else if (q.type === 'msq' && q.options?.length >= 4) {
        const picks = isTopper ? [q.options[0].id, q.options[1].id, q.options[3].id] : [q.options[0].id];
        await apiReq('PUT', `/my/attempts/${attId}/answers/${q.id}`, st, { selectedOptions: picks }, devHeaders);
      } else if (q.type === 'nat') {
        await apiReq('PUT', `/my/attempts/${attId}/answers/${q.id}`, st, { natValue: isWeak ? 6 : 7 }, devHeaders);
      } else if (q.type === 'fib') {
        await apiReq('PUT', `/my/attempts/${attId}/answers/${q.id}`, st, { textValue: isWeak ? '2' : '1' }, devHeaders);
      } else if (q.type === 'descriptive') {
        descQId = q.id;
        await apiReq(
          'PUT',
          `/my/attempts/${attId}/answers/${q.id}`,
          st,
          { textValue: sampleDescriptiveTexts[idx % sampleDescriptiveTexts.length] },
          devHeaders,
        );
      }
    }
    if (idx === submitCandidates.length - 1 || idx === 1) {
      soft(
        `event-${st.email}`,
        await apiReq('POST', `/my/attempts/${attId}/events`, st, { type: 'tab_switch', details: { awaySeconds: 14 } }, devHeaders),
      );
    }
    must(`submit-${st.email}`, await apiReq('POST', `/my/attempts/${attId}/submit`, st, undefined, devHeaders));
    submittedAttempts.push({ student: st, attemptId: attId, descQId });
  }

  // Also have stu2 actively writing openAssign (in_progress) so LiveBoard & Controller show an active student!
  const openAtts = (
    await db.query(
      `select id, user_id from public.test_attempts where org_id = $1 and assignment_id = $2`,
      [orgId, openAssign.id],
    )
  ).rows;
  let stu2OpenAttId = openAtts.find((a) => a.user_id === stu2.id)?.id;
  if (!stu2OpenAttId) {
    const dev2 = { 'X-Device-Id': 'b'.repeat(64) };
    const startedOpen = soft(
      'start-open-stu2',
      await apiReq('POST', `/my/assignments/${openAssign.id}/start`, stu2, { consent: { rules: ['Full screen', 'No copy or paste'], webcam: false } }, dev2),
    );
    if (startedOpen?.attemptId) {
      stu2OpenAttId = startedOpen.attemptId;
      const firstMcq = startedOpen.questions?.find((q) => q.type === 'mcq' && q.options?.[1]);
      if (firstMcq) {
        await apiReq('PUT', `/my/attempts/${stu2OpenAttId}/answers/${firstMcq.id}`, stu2, { selectedOptions: [firstMcq.options[1].id] }, dev2);
      }
      soft(
        'open-browser-signal',
        await apiReq('POST', `/orgs/${orgId}/security/attempts/${stu2OpenAttId}/browser-signal`, stu2, {
          signal: 'fullscreen_exit',
          durationSeconds: 6,
          detail: 'Simulated demo focus exit',
        }, dev2),
      );
    }
  }

  log('W5/W6 tests, exam builder & attempts synced');

  // ── W7: Exam Operations (Centres, Rooms, Workstations, Sessions, Seating, Admit Cards) ─
  const existingCentres = soft('list-centres', await apiReq('GET', `/orgs/${orgId}/ops/centres`, controller)) ?? [];
  const mainCentre =
    existingCentres.find((c) => c.code === 'CENTRE-MAIN') ??
    soft(
      'create-centre',
      await apiReq('POST', `/orgs/${orgId}/ops/centres`, controller, {
        campusId: mainCampus?.id,
        name: 'Central Examination Complex',
        code: 'CENTRE-MAIN',
        address: 'Academic Block B, Ground & 2nd Floor',
      }),
    );

  const existingRooms = soft('list-rooms', await apiReq('GET', `/orgs/${orgId}/ops/rooms`, controller)) ?? [];
  const labRoom =
    existingRooms.find((r) => r.code === 'LAB-A') ??
    (mainCentre?.id
      ? soft(
          'create-room-lab',
          await apiReq('POST', `/orgs/${orgId}/ops/rooms`, controller, {
            centreId: mainCentre.id,
            name: 'Programming Lab A',
            code: 'LAB-A',
            roomType: 'computer_lab',
            seatingCapacity: 40,
            workstationCount: 20,
          }),
        )
      : null);
  const hallRoom =
    existingRooms.find((r) => r.code === 'HALL-101') ??
    (mainCentre?.id
      ? soft(
          'create-room-hall',
          await apiReq('POST', `/orgs/${orgId}/ops/rooms`, controller, {
            centreId: mainCentre.id,
            name: 'Main Auditorium Hall 101',
            code: 'HALL-101',
            roomType: 'hall',
            seatingCapacity: 120,
            workstationCount: 0,
          }),
        )
      : null);

  if (labRoom?.id) {
    const ws = soft('list-ws', await apiReq('GET', `/orgs/${orgId}/ops/rooms/${labRoom.id}/workstations`, controller)) ?? [];
    if (ws.length === 0) {
      soft(
        'create-ws',
        await apiReq('POST', `/orgs/${orgId}/ops/rooms/${labRoom.id}/workstations`, controller, {
          prefix: 'WS',
          count: 10,
          specs: { os: 'Ubuntu 24.04 LTS', ramGb: 16, browser: 'Safe Exam Environment' },
        }),
      );
    }
  }

  const calendar = soft('list-calendar', await apiReq('GET', `/orgs/${orgId}/ops/calendar`, controller)) ?? [];
  let liveSession = calendar.find((s) => s.assignmentId === openAssign.id);
  if (!liveSession && labRoom?.id) {
    const createdSess = soft(
      'create-live-session',
      await apiReq('POST', `/orgs/${orgId}/ops/sessions`, controller, {
        assignmentId: openAssign.id,
        roomId: labRoom.id,
        sessionLabel: 'CS302 Lab Batch A Session',
        startsAt: isoAt(-60 * 60_000),
        endsAt: isoAt(4 * 3600_000),
        labPractical: true,
      }),
    );
    liveSession = createdSess;
  }
  let completedSession = calendar.find((s) => s.assignmentId === completedAssign.id);
  if (!completedSession && hallRoom?.id) {
    completedSession = soft(
      'create-hall-session',
      await apiReq('POST', `/orgs/${orgId}/ops/sessions`, controller, {
        assignmentId: completedAssign.id,
        roomId: hallRoom.id,
        sessionLabel: 'CS301 Hall 101 Session',
        startsAt: isoAt(-12 * 3600_000),
        endsAt: isoAt(-2 * 3600_000),
        labPractical: false,
      }),
    );
  }

  if (liveSession?.id) {
    const existingSeat = soft('list-seating', await apiReq('GET', `/orgs/${orgId}/ops/sessions/${liveSession.id}/seating`, controller)) ?? [];
    if (existingSeat.length === 0) {
      soft(
        'auto-seat-live',
        await apiReq('POST', `/orgs/${orgId}/ops/sessions/${liveSession.id}/auto-seat`, controller, {
          prefix: 'L',
        }),
      );
    }
    const existingInvig = soft('list-invig', await apiReq('GET', `/orgs/${orgId}/ops/sessions/${liveSession.id}/invigilators`, controller)) ?? [];
    if (existingInvig.length === 0) {
      soft(
        'assign-invig',
        await apiReq('POST', `/orgs/${orgId}/ops/sessions/${liveSession.id}/invigilators`, controller, {
          userId: invigilator.id,
          roleLabel: 'Chief Lab Invigilator',
        }),
      );
    }
    // Check-in & verify stu1/stu2 + generate admit cards
    soft(
      'checkin-stu1',
      await apiReq('POST', `/orgs/${orgId}/ops/assignments/${openAssign.id}/check-in`, invigilator, {
        userId: stu1.id,
        sessionId: liveSession.id,
        status: 'checked_in',
      }),
    );
    soft(
      'verify-id-stu1',
      await apiReq('POST', `/orgs/${orgId}/ops/assignments/${openAssign.id}/verify-identity`, invigilator, {
        userId: stu1.id,
        verified: true,
        note: 'Verified institute smart ID at Lab A entrance',
      }),
    );
    soft(
      'authorize-stu1',
      await apiReq('POST', `/orgs/${orgId}/ops/assignments/${openAssign.id}/authorize-start`, invigilator, {
        userId: stu1.id,
        authorized: true,
        sessionId: liveSession.id,
      }),
    );
    soft(
      'checkin-stu2',
      await apiReq('POST', `/orgs/${orgId}/ops/assignments/${openAssign.id}/check-in`, invigilator, {
        userId: stu2.id,
        sessionId: liveSession.id,
        status: 'present',
      }),
    );
    soft(
      'admit-cards-live',
      await apiReq('POST', `/orgs/${orgId}/ops/assignments/${openAssign.id}/admit-cards/generate`, controller, {
        regenerate: false,
      }),
    );
    // Log a resolved interruption only if none exist yet
    const existingInt = soft('list-interruptions', await apiReq('GET', `/orgs/${orgId}/ops/interruptions`, controller)) ?? [];
    if (existingInt.length === 0) {
      soft(
        'pause-demo',
        await apiReq('POST', `/orgs/${orgId}/ops/sessions/${liveSession.id}/pause`, controller, {
          reason: 'Brief power UPS transfer check before start',
          severity: 'medium',
        }),
      );
      soft(
        'resume-demo',
        await apiReq('POST', `/orgs/${orgId}/ops/sessions/${liveSession.id}/resume`, controller, {
          extendMinutes: 5,
          resolutionNote: 'UPS stabilized; +5 min compensatory grace added',
        }),
      );
    }
    // Accommodation on openAssign for last student
    const accStu = students[students.length - 1];
    soft(
      'accommodation-v2',
      await apiReq('PUT', `/orgs/${orgId}/ops/assignments/${openAssign.id}/accommodations-v2/${accStu.id}`, controller, {
        extraPercent: 25,
        extraMinutesFixed: 10,
        altArrangementNote: 'Approved extra writing time accommodation',
      }),
    );
  }

  log('W7 operations synced');

  // ── W8: Evaluation (Rubrics, Blind Policy, Multi-Evaluator, Moderation, Scorecards) ─
  const existingRubrics = soft('list-rubrics', await apiReq('GET', `/orgs/${orgId}/evaluation/rubrics`, evaluator1)) ?? [];
  const mainRubric =
    existingRubrics.find((r) => r.name === 'DSA Conceptual Depth Rubric') ??
    soft(
      'create-rubric',
      await apiReq('POST', `/orgs/${orgId}/evaluation/rubrics/generate-template`, evaluator1, {
        name: 'DSA Conceptual Depth Rubric',
        kind: 'descriptive',
        totalMarks: 5,
        save: true,
      }),
    );

  // Configure non-locked blind policy with 2-evaluator pass variance check
  soft(
    'eval-policy',
    await apiReq('PUT', `/orgs/${orgId}/evaluation/assignments/${completedAssign.id}/policy`, controller, {
      enforceBlind: true,
      evaluatorsRequired: 2,
      varianceThreshold: 1.5,
      moderationRequired: false,
      rubricId: mainRubric?.id ?? null,
      slaHours: 24,
      peerReviewEnabled: true,
      peerReviewsPerSubmission: 1,
    }),
  );

  // Pick a real descriptive question from midSemTest
  const descQuestionId =
    midSemTest.questions?.find((q) => q.type === 'descriptive')?.id ?? submittedAttempts[0]?.descQId;
  const firstSub = submittedAttempts[0];
  if (firstSub?.attemptId && descQuestionId) {
    const existingEvalAssigns =
      soft('list-eval-assigns', await apiReq('GET', `/orgs/${orgId}/evaluation/assignments/${completedAssign.id}/evaluators`, controller)) ??
      [];
    if (existingEvalAssigns.length === 0) {
      soft(
        'assign-evaluators',
        await apiReq('POST', `/orgs/${orgId}/evaluation/assignments/${completedAssign.id}/evaluators`, controller, {
          assignments: [
            { attemptId: firstSub.attemptId, evaluatorId: evaluator1.id, passNumber: 1 },
            ...(evaluator2.id !== evaluator1.id
              ? [{ attemptId: firstSub.attemptId, evaluatorId: evaluator2.id, passNumber: 2 }]
              : []),
          ],
        }),
      );
      soft(
        'eval-score-1',
        await apiReq('POST', `/orgs/${orgId}/evaluation/assignments/${completedAssign.id}/scores`, evaluator1, {
          attemptId: firstSub.attemptId,
          questionId: descQuestionId,
          passNumber: 1,
          marks: 4,
          feedback: 'Clear explanation of skewed BST chain and O(log n) guarantee.',
        }),
      );
      if (evaluator2.id !== evaluator1.id) {
        soft(
          'eval-score-2',
          await apiReq('POST', `/orgs/${orgId}/evaluation/assignments/${completedAssign.id}/scores`, evaluator2, {
            attemptId: firstSub.attemptId,
            questionId: descQuestionId,
            passNumber: 2,
            marks: 5,
            feedback: 'Complete reasoning with concrete sorted-key example.',
          }),
        );
        soft(
          'eval-reconcile',
          await apiReq('POST', `/orgs/${orgId}/evaluation/assignments/${completedAssign.id}/reconcile`, controller, {
            attemptId: firstSub.attemptId,
            questionId: descQuestionId,
            strategy: 'higher',
            reason: 'Awarded full mark after checking sorted input counterexample',
          }),
        );
      }
    }

    const existingScorecards = soft('list-scorecards', await apiReq('GET', `/orgs/${orgId}/evaluation/scorecards`, evaluator1)) ?? [];
    if (!existingScorecards.some((s) => s.title === 'Lab Practical Viva Evaluation')) {
      soft(
        'create-scorecard',
        await apiReq('POST', `/orgs/${orgId}/evaluation/scorecards`, evaluator1, {
          assignmentId: openAssign.id,
          studentId: stu2.id,
          kind: 'viva',
          title: 'Lab Practical Viva Evaluation',
          rubricId: mainRubric?.id ?? null,
          totalMarks: 5,
          awardedMarks: 4.5,
          remarks: 'Confidently explained index selection and aggregate filters.',
          status: 'approved',
        }),
      );
    }
  }

  log('W8 evaluation synced');

  // ── W9: Results, Grade Scales, SGPA, Keys, Objections & Re-evals ──────────
  const existingScales = soft('list-scales', await apiReq('GET', `/orgs/${orgId}/results/grade-scales`, controller)) ?? [];
  const defaultScale =
    existingScales.find((s) => s.isDefault) ??
    soft(
      'create-scale',
      await apiReq('POST', `/orgs/${orgId}/results/grade-scales`, controller, {
        name: 'CBCS 10-Point Scale',
        isDefault: true,
        bands: CBCS_BANDS,
      }),
    );

  const compRes = soft(
    'compute-results',
    await apiReq('POST', `/orgs/${orgId}/results/assignments/${completedAssign.id}/compute`, controller, {
      gradeScaleId: defaultScale?.id,
    }),
  );
  if (compRes?.records?.length >= 2) {
    const lastRec = compRes.records[compRes.records.length - 1];
    if (!lastRec.withheld) {
      soft(
        'withhold-last',
        await apiReq('POST', `/orgs/${orgId}/results/records/${lastRec.id}/withhold`, controller, {
          withheld: true,
          reason: 'Pending proctoring telemetry clarification',
        }),
      );
    }
    soft(
      'publish-results',
      await apiReq('POST', `/orgs/${orgId}/results/assignments/${completedAssign.id}/publish-schedule`, controller, {
        action: 'publish_now',
        visibilityNote: 'Official mid-unit marks released by Exam Controller.',
      }),
    );
  }
  if (sem5?.id) {
    soft(
      'compute-sgpa',
      await apiReq('POST', `/orgs/${orgId}/results/semester-summaries/compute`, controller, {
        semesterId: sem5.id,
      }),
    );
  }
  const existingKeys = soft('list-keys', await apiReq('GET', `/orgs/${orgId}/results/assignments/${completedAssign.id}/keys`, controller));
  if (!existingKeys?.releases?.length) {
    soft(
      'release-provisional-key',
      await apiReq('POST', `/orgs/${orgId}/results/assignments/${completedAssign.id}/keys/release`, controller, {
        kind: 'provisional',
        objectionDeadline: isoAt(3 * 86400_000),
      }),
    );
  }
  const firstMcqQId = midSemTest.questions?.find((q) => q.type === 'mcq')?.id;
  const existingObjections =
    soft('list-objections', await apiReq('GET', `/orgs/${orgId}/results/assignments/${completedAssign.id}/objections`, controller)) ?? [];
  if (existingObjections.length === 0 && firstMcqQId) {
    soft(
      'submit-objection',
      await apiReq('POST', `/my/assignments/${completedAssign.id}/objections`, stu2, {
        questionId: firstMcqQId,
        claimText: 'Clarify whether LIFO vs deque phrasing allows Stack only.',
      }),
    );
  }
  const existingReevals =
    soft('list-reevals', await apiReq('GET', `/orgs/${orgId}/results/assignments/${completedAssign.id}/reevaluations`, controller)) ?? [];
  if (existingReevals.length === 0 && firstSub?.attemptId && descQuestionId) {
    soft(
      'submit-reeval',
      await apiReq('POST', `/my/assignments/${completedAssign.id}/reevaluations`, stu2, {
        attemptId: firstSub.attemptId,
        questionId: descQuestionId,
        reason: 'Requesting verification of step marks for rotation complexity analysis.',
      }),
    );
  }

  log('W9 results & objections synced');

  // ── W10: Security & Integrity (Settings, Incidents, Appeals, Similarity) ──
  soft(
    'sec-settings',
    await apiReq('PUT', `/orgs/${orgId}/security/assignments/${openAssign.id}/security-settings`, invigilator, {
      deliveryMode: 'monitored',
      blockPrint: true,
      detectDevtools: true,
      detectMultiScreen: true,
      requireScreenSharePerm: false,
      singleActiveSession: true,
      webcamDisclosureText: 'Periodic snapshots and browser telemetry are stored for human review only.',
      screenDisclosureText: 'Tab focus and full-screen events are logged.',
    }),
  );

  const existingInc = soft('list-incidents', await apiReq('GET', `/orgs/${orgId}/security/incidents`, invigilator));
  const incItems = existingInc?.items ?? existingInc?.incidents ?? [];
  if (incItems.length === 0 && firstSub?.attemptId) {
    const inc1 = soft(
      'create-incident-1',
      await apiReq('POST', `/orgs/${orgId}/security/incidents`, invigilator, {
        assignmentId: completedAssign.id,
        attemptId: firstSub.attemptId,
        studentId: stu2.id,
        category: 'tab_switch',
        source: 'browser',
        note: 'Repeated tab switch during written answer response.',
      }),
    );
    if (inc1?.id) {
      soft(
        'inc-under-review',
        await apiReq('POST', `/orgs/${orgId}/security/incidents/${inc1.id}/transition`, invigilator, {
          toStatus: 'under_review',
          note: 'Inspector checking revision timestamps.',
        }),
      );
      soft(
        'inc-warn',
        await apiReq('POST', `/orgs/${orgId}/security/incidents/${inc1.id}/transition`, invigilator, {
          toStatus: 'warning_issued',
          decisionNote: 'First formal warning issued pending student clarification.',
        }),
      );
      soft(
        'inc-appeal',
        await apiReq('POST', `/orgs/${orgId}/security/my/incidents/${inc1.id}/appeal`, stu2, {
          appealText: 'System battery warning popped out of fullscreen for 6 seconds.',
        }),
      );
    }
  }

  const existingSimJobs =
    soft('list-sim-jobs', await apiReq('GET', `/orgs/${orgId}/security/assignments/${completedAssign.id}/similarity/jobs`, invigilator)) ?? [];
  if (existingSimJobs.length === 0) {
    soft(
      'run-similarity',
      await apiReq('POST', `/orgs/${orgId}/security/assignments/${completedAssign.id}/similarity/run`, invigilator, {
        kind: 'written',
      }),
    );
  }

  log('W10 security & integrity synced');

  // ── W11: Analytics Hub (CO/PO, CIA Scheme, Remedial Plans) ───────────────
  const existingCos = soft('list-cos', await apiReq('GET', `/orgs/${orgId}/analytics-v2/course-outcomes`, faculty)) ?? [];
  if (existingCos.length === 0 && subjDsa?.id) {
    const co1 = soft(
      'create-co1',
      await apiReq('POST', `/orgs/${orgId}/analytics-v2/course-outcomes`, faculty, {
        subjectId: subjDsa.id,
        code: 'CO1',
        description: 'Analyze asymptotic time complexity of linear and tree algorithms',
        targetPercent: 65,
        poMappings: { PO1: 3, PO2: 2 },
      }),
    );
    const co2 = soft(
      'create-co2',
      await apiReq('POST', `/orgs/${orgId}/analytics-v2/course-outcomes`, faculty, {
        subjectId: subjDsa.id,
        code: 'CO2',
        description: 'Select appropriate hashing, balanced BST, or graph structures',
        targetPercent: 60,
        poMappings: { PO2: 3, PO3: 2 },
      }),
    );
    if (co1?.id && firstMcqQId) {
      soft(
        'map-co1-q',
        await apiReq('PUT', `/orgs/${orgId}/analytics-v2/questions/${firstMcqQId}/co-mappings`, faculty, {
          mappings: [{ coId: co1.id, weight: 1 }],
        }),
      );
    }
    if (co2?.id && descQuestionId) {
      soft(
        'map-co2-q',
        await apiReq('PUT', `/orgs/${orgId}/analytics-v2/questions/${descQuestionId}/co-mappings`, faculty, {
          mappings: [{ coId: co2.id, weight: 1 }],
        }),
      );
    }
  }
  const existingCia = soft('list-cia', await apiReq('GET', `/orgs/${orgId}/analytics-v2/cia-schemes`, faculty)) ?? [];
  if (existingCia.length === 0 && subjDsa?.id && yearCurrent?.id) {
    soft(
      'create-cia',
      await apiReq('POST', `/orgs/${orgId}/analytics-v2/cia-schemes`, faculty, {
        subjectId: subjDsa.id,
        academicYearId: yearCurrent.id,
        semesterId: sem5?.id,
        name: 'CS301 Continuous Internal Evaluation (40%)',
        components: [{ label: 'Mid-Unit Test', weightPercent: 100, assignmentIds: [completedAssign.id] }],
      }),
    );
  }
  const existingRemedial = soft('list-remedial', await apiReq('GET', `/orgs/${orgId}/analytics-v2/remedial-plans`, faculty)) ?? [];
  if (existingRemedial.length === 0 && subjDsa?.id) {
    soft(
      'create-remedial',
      await apiReq('POST', `/orgs/${orgId}/analytics-v2/remedial-plans`, faculty, {
        title: 'CS301 Core Data Structures Bridge Clinic',
        subjectId: subjDsa.id,
        sourceAssignmentId: completedAssign.id,
        studentIds: students.slice(-2).map((s) => s.id),
        reason: 'Support session for students needing extra practice on balanced trees.',
        scheduledFor: isoAt(4 * 86400_000),
      }),
    );
  }

  log('W11 analytics synced');

  // ── W12: Placements & Placement Hub (Drives, Rounds, Interviews, Readiness) ─
  const existingDrives = soft('list-drives', await apiReq('GET', `/orgs/${orgId}/drives`, tpo)) ?? [];
  let driveMain = existingDrives.find((d) => d.company === 'Acme Cloud Systems');
  if (!driveMain) {
    driveMain = soft(
      'create-drive-acme',
      await apiReq('POST', `/orgs/${orgId}/drives`, tpo, {
        company: 'Acme Cloud Systems',
        roleTitle: 'Software Engineer Intern 2027',
        jobType: 'internship',
        ctc: '12.5 LPA PPO',
        location: 'Bengaluru / Hybrid',
        batchIds: [batchMain.id],
        eligibility: { minCgpa: 7.0, maxBacklogs: 0, departmentIds: [deptCse.id] },
        applyBy: isoAt(14 * 86400_000),
        description: 'Quantitative & CS screen followed by technical problem solving interview.',
        open: true,
      }),
    );
    if (driveMain?.id) {
      await apiReq('PATCH', `/orgs/${orgId}/drives/${driveMain.id}`, tpo, { status: 'open' }).catch(() => {});
    }
  }
  if (!existingDrives.some((d) => d.company === 'Veritas Data Labs')) {
    const d2 = soft(
      'create-drive-veritas',
      await apiReq('POST', `/orgs/${orgId}/drives`, tpo, {
        company: 'Veritas Data Labs',
        roleTitle: 'Backend & SQL Analyst',
        jobType: 'full_time',
        ctc: '8.5 LPA',
        location: 'Pune',
        batchIds: [batchMain.id],
        eligibility: { minCgpa: 6.5, maxBacklogs: 1 },
        applyBy: isoAt(21 * 86400_000),
        description: 'Database optimization, REST APIs, and analytical reasoning.',
        open: true,
      }),
    );
    if (d2?.id) {
      await apiReq('PATCH', `/orgs/${orgId}/drives/${d2.id}`, tpo, { status: 'open' }).catch(() => {});
    }
  }

  if (driveMain?.id) {
    for (const applicant of students.slice(0, Math.min(3, students.length))) {
      soft(
        `apply-drive-${applicant.email}`,
        await apiReq('POST', `/my/drives/${driveMain.id}/apply`, applicant, {}),
      );
    }
    const existingRounds =
      soft('list-rounds', await apiReq('GET', `/orgs/${orgId}/placement-v2/drives/${driveMain.id}/rounds`, tpo)) ?? [];
    if (existingRounds.length === 0) {
      const r1 = soft(
        'create-round-1',
        await apiReq('POST', `/orgs/${orgId}/placement-v2/drives/${driveMain.id}/rounds`, tpo, {
          name: 'Round 1: Aptitude & CS Screen',
          kind: 'aptitude',
          assignmentId: completedAssign.id,
          cutoffPercent: 60,
          scheduledAt: isoAt(-2 * 86400_000),
        }),
      );
      const r2 = soft(
        'create-round-2',
        await apiReq('POST', `/orgs/${orgId}/placement-v2/drives/${driveMain.id}/rounds`, tpo, {
          name: 'Round 2: Technical Interview',
          kind: 'interview',
          scheduledAt: isoAt(2 * 86400_000),
        }),
      );
      if (r1?.id) {
        soft(
          'save-round-scores',
          await apiReq('POST', `/orgs/${orgId}/placement-v2/drives/${driveMain.id}/round-scores`, tpo, {
            roundId: r1.id,
            entries: [
              { studentId: stu1.id, score: 45, maxScore: 50 },
              { studentId: stu2.id, score: 38, maxScore: 50 },
            ],
          }),
        );
        soft(
          'shortlist-round-1',
          await apiReq('POST', `/orgs/${orgId}/placement-v2/drives/${driveMain.id}/rounds/${r1.id}/shortlist`, tpo, {
            cutoffPercent: 60,
            syncRegistrations: true,
          }),
        );
      }
      if (r2?.id) {
        const iv = soft(
          'schedule-interview',
          await apiReq('POST', `/orgs/${orgId}/placement-v2/drives/${driveMain.id}/interviews`, tpo, {
            roundId: r2.id,
            studentId: stu1.id,
            interviewerId: faculty.id,
            scheduledAt: isoAt(2 * 86400_000),
            durationMinutes: 45,
            locationOrLink: 'Placement Panel Room 2',
          }),
        );
        if (iv?.id) {
          soft(
            'update-interview',
            await apiReq('PATCH', `/orgs/${orgId}/placement-v2/drives/${driveMain.id}/interviews/${iv.id}`, tpo, {
              outcome: 'selected',
              score: 91,
              feedback: 'Strong algorithmic reasoning and clean SQL fundamentals.',
            }),
          );
        }
      }
    }
    soft(
      'compute-readiness',
      await apiReq('POST', `/orgs/${orgId}/placement-v2/readiness/compute`, tpo, {
        studentIds: students.slice(0, Math.min(4, students.length)).map((s) => s.id),
      }),
    );
  }

  log('W12 placement hub synced');

  // ── W13: Notifications & Announcements ────────────────────────────────────
  const existingAnnouncements =
    soft('list-announcements', await apiReq('GET', `/orgs/${orgId}/notifications/announcements`, admin))?.items ?? [];
  if (!existingAnnouncements.some((a) => a.title === 'CS302 Practical Exam Guidelines')) {
    soft(
      'create-ann-1',
      await apiReq('POST', `/orgs/${orgId}/notifications/announcements`, admin, {
        title: 'CS302 Practical Exam Guidelines',
        body: 'Report to Programming Lab A 15 minutes before the session with your valid admit card.',
        audienceType: 'all',
        pinned: true,
        publishNow: true,
      }),
    );
  }
  if (!existingAnnouncements.some((a) => a.title === 'CS301 Provisional Key Open for Review')) {
    soft(
      'create-ann-2',
      await apiReq('POST', `/orgs/${orgId}/notifications/announcements`, admin, {
        title: 'CS301 Provisional Key Open for Review',
        body: 'Students may submit question objections in My College -> Results before the deadline.',
        audienceType: 'batch',
        audienceId: batchMain.id,
        publishNow: true,
      }),
    );
  }

  log('W13 notifications synced');

  // ── W14: Integrations & DPDP Compliance ───────────────────────────────────
  const existingApiKeys = soft('list-api-keys', await apiReq('GET', `/orgs/${orgId}/integrations/api-keys`, owner))?.keys ?? [];
  if (existingApiKeys.length === 0) {
    soft(
      'create-api-key',
      await apiReq('POST', `/orgs/${orgId}/integrations/api-keys`, owner, {
        name: 'ERP Roster & Marks Sync Key',
        scopes: ['roster:read', 'results:read'],
      }),
    );
  }
  const existingWebhooks = soft('list-webhooks', await apiReq('GET', `/orgs/${orgId}/integrations/webhooks`, owner))?.webhooks ?? [];
  if (existingWebhooks.length === 0) {
    soft(
      'create-webhook',
      await apiReq('POST', `/orgs/${orgId}/integrations/webhooks`, owner, {
        name: 'University ERP Webhook',
        url: 'https://erp.example.edu/webhooks/forge-campus',
        events: ['result.published', 'assignment.published'],
      }),
    );
  }

  const existingConsents = soft('list-consents', await apiReq('GET', `/orgs/${orgId}/compliance/consents`, owner))?.consents ?? [];
  if (existingConsents.length === 0) {
    soft(
      'create-consent-stu1',
      await apiReq('POST', `/orgs/${orgId}/compliance/my/consents`, stu1, {
        consentType: 'privacy_notice',
        policyVersion: '2026.1',
        granted: true,
        disclosureSnapshot: 'Accepted institutional DPDP assessment privacy notice.',
      }),
    );
    soft(
      'create-evidence-log',
      await apiReq('POST', `/orgs/${orgId}/compliance/evidence-access`, owner, {
        targetType: 'answer_script',
        targetId: firstSub?.attemptId ?? openAssign.id,
        subjectUserId: stu2.id,
        action: 'view',
        reason: 'Routine moderation quality verification.',
      }),
    );
    soft(
      'create-a11y-exc',
      await apiReq('POST', `/orgs/${orgId}/compliance/accessibility-exceptions`, owner, {
        userId: students[students.length - 1].id,
        assignmentId: openAssign.id,
        exceptionType: 'extra_breaks',
        justification: 'Institutional accessibility committee accommodation.',
      }),
    );
  }

  log('W14 integrations & compliance synced');

  // ── W15: College Content, Courses & Community ─────────────────────────────
  const existingOwnCourses = soft('list-own-courses', await apiReq('GET', `/orgs/${orgId}/content/courses`, faculty)) ?? [];
  let ownCourse = existingOwnCourses.find((c) => c.title === 'CS301 Algorithms & Interview Bridge');
  if (!ownCourse) {
    ownCourse = soft(
      'create-own-course',
      await apiReq('POST', `/orgs/${orgId}/content/courses`, faculty, {
        title: 'CS301 Algorithms & Interview Bridge',
        description: 'Targeted walkthrough on stacks, hash maps, balanced trees, and complexity proofs.',
        difficulty: 'intermediate',
      }),
    );
    if (ownCourse?.id) {
      const ch = soft(
        'create-own-chapter',
        await apiReq('POST', `/orgs/${orgId}/content/courses/${ownCourse.id}/chapters`, faculty, {
          title: 'Chapter 1: Complexity & Hash Collisions',
          estMinutes: 25,
          storyHook: 'Why hash tables stay O(1) in practice while degrading gracefully.',
        }),
      );
      if (ch?.id) {
        soft(
          'create-own-steps',
          await apiReq('PUT', `/orgs/${orgId}/content/chapters/${ch.id}/steps`, faculty, {
            steps: [
              {
                type: 'doc',
                title: 'Asymptotic Cheatsheet',
                content: { doc_md: '### Key Recurrences\n- Binary search: $T(n) = T(n/2) + O(1) = O(\\log n)$\n- Merge sort: $T(n) = 2T(n/2) + O(n) = O(n \\log n)$' },
              },
            ],
          }),
        );
      }
      soft(
        'publish-own-course',
        await apiReq('PATCH', `/orgs/${orgId}/content/courses/${ownCourse.id}`, faculty, { published: true }),
      );
    }
  }

  const existingMaterials = soft('list-materials', await apiReq('GET', `/orgs/${orgId}/content/materials`, faculty)) ?? [];
  if (existingMaterials.length === 0) {
    soft(
      'create-material-1',
      await apiReq('POST', `/orgs/${orgId}/content/materials`, faculty, {
        title: 'CS301 Quick Revision Formula Sheet',
        kind: 'note',
        body: 'Balanced BST height <= 1.44 log2(n + 2). Always check boundary conditions on empty trees.',
        batchId: batchMain.id,
        courseId: ownCourse?.id ?? null,
        tags: ['dsa', 'midsem'],
        published: true,
      }),
    );
  }

  if (ownCourse?.id) {
    const existingCourseAssigns = soft('list-ca', await apiReq('GET', `/orgs/${orgId}/course-assignments`, faculty)) ?? [];
    if (!existingCourseAssigns.some((ca) => ca.courseId === ownCourse.id)) {
      soft(
        'assign-own-course',
        await apiReq('POST', `/orgs/${orgId}/course-assignments`, faculty, {
          batchId: batchMain.id,
          courseId: ownCourse.id,
          title: 'Pre-Placement DSA Refresher',
          dueAt: isoAt(10 * 86400_000),
          publish: true,
        }),
      );
    }
  }

  const existingThreads = soft('list-threads', await apiReq('GET', `/community/${orgId}/threads`, faculty)) ?? [];
  if (existingThreads.length === 0) {
    soft(
      'create-thread-1',
      await apiReq('POST', `/community/${orgId}/threads`, stu1, {
        kind: 'doubt',
        title: 'How does blind evaluation mask student roll numbers during grading?',
        body: 'Curious whether evaluators see any identifying headers when grading descriptive scripts.',
        tags: ['evaluation', 'policy'],
      }),
    );
  }

  log('W15 content, courses & community synced');

  return {
    deptId: deptCse.id,
    batchId: batchMain.id,
    semesterId: sem5?.id ?? null,
    subjectId: subjDsa?.id ?? null,
    testId: midSemTest.id,
    sqlTestId: sqlLiveTest.id,
    openAssignmentId: openAssign.id,
    releasedAssignmentId: completedAssign.id,
    upcomingAssignmentId: upcomingAssign?.id ?? null,
    s2AttemptId: firstSub?.attemptId ?? null,
    driveId: driveMain?.id ?? null,
    qBankId: qBank1?.id ?? null,
  };
}
