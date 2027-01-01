# Learning Haven Curriculum Research & Course Ecosystem

**Research Date:** 2026-12-31  
**Scope:** Full empirical audit of all user-submitted GitHub repositories, GitHub organizations (paginated via REST & GraphQL APIs), external non-repository learning sites, `boot_dev/` live product captures, and `learning-haven-ui` database/import schemas. Zero repositories were cloned or downloaded as ZIPs.

---

## Deliverables Index (`data/research/`)

| Deliverable | File | Coverage & Status |
|---|---|---|
| **Inventory** | [repository-inventory.csv](file:///home/unknown/Desktop/projects/learning-haven-ui/data/research/repository-inventory.csv) | **155 rows** covering all 15 GitHub organizations, 128 directly inspected HTTP-200 repos, 4 moved/404 URLs, and 8 non-repository resources (zero rows left unresearched). |
| **Research Matrix** | [research-matrix.csv](file:///home/unknown/Desktop/projects/learning-haven-ui/data/research/research-matrix.csv) | **106 rows** comparing Subject, 16-category classification, Languages, Levels, Lesson Structure, Exercise/Project Quality, Strengths, Weaknesses, Licences, and Maintenance/Commit revision. |
| **Deliverable 1 (Research & Methodology)** | [verified-source-notes.md](file:///home/unknown/Desktop/projects/learning-haven-ui/data/research/verified-source-notes.md) | Empirical findings (archived orgs, 404/moved links, Hexlet EN/RU asymmetry, Runestone book resolution) + Phase 2 comparative methodology synthesis (Boot.dev, Exercism, freeCodeCamp, The Odin Project, Microsoft, Carpentries, Runestone/OpenDSA). |
| **Deliverable 2 (Master Architecture)** | [curriculum-architecture.md](file:///home/unknown/Desktop/projects/learning-haven-ui/data/research/curriculum-architecture.md) | Shared foundations spine, 12 Language Academies, DSA Academy, Full-Stack Academy, 11 Specialized Academies, prerequisite graph, and 1:1 mapping to `learning-haven-ui` tables. |
| **Deliverable 3 (Course Blueprints)** | [course-blueprints.md](file:///home/unknown/Desktop/projects/learning-haven-ui/data/research/course-blueprints.md) | Detailed topic-by-topic Level 0–4 lesson blueprints & progressive project ladders for all 12 programming languages, DSA, Full-Stack, and 11 Specialized Academies. |
| **Deliverable 4 (Authoring Standard)** | [authoring-standard.md](file:///home/unknown/Desktop/projects/learning-haven-ui/data/research/authoring-standard.md) | 10-step lesson standard, Golden Teaching Rules, exact schemas for all 8 lesson formats aligned to `contentImport.schemas.ts` & `csv.util.ts`, mastery gates, spaced repetition, and 5-dimension project rubric. |
| **Deliverable 5 (Provenance & Licences)** | [provenance.csv](file:///home/unknown/Desktop/projects/learning-haven-ui/data/research/provenance.csv) | **140 rows** recording exact canonical URLs, branches, 40-char commit SHAs, verified license files, attribution notices, and reuse/adapt/reference classification (all cleared per user directive). |
| **Deliverable 6 (Gaps, V1 Plan & QA)** | [v1-and-gaps.md](file:///home/unknown/Desktop/projects/learning-haven-ui/data/research/v1-and-gaps.md) | Reuse/Adapt/Create gap analysis across every academy, scored V1 launch plan, infrastructure notes, and Phase 10 dual-perspective QA audit (Complete Beginner & Experienced Developer). |
| **W3Schools Enhancement Audit** | [w3schools-enhancement-report.md](file:///home/unknown/Desktop/projects/learning-haven-ui/data/research/w3schools-enhancement-report.md) | Live 2026 audit of `w3schools.com` across Python, JS, TS, Java, and Go, mapping W3Schools' quick-reference tables, 2026 topics (`match`, `bytes`, `Temporal`, `TS 5.x`, `TreeSet`, `%#v`), and 25 new coding drills into `data/courses/`. |

---

## Interactive V1 Top-5 Language Courses (`data/courses/`)

Inspired by `boot_dev/` pedagogy and 100% compatible with `learning-haven-ui`'s staged bulk-import pipeline (`POST /api/admin/content/import` for `chapters_meta`, `chapter_steps`, `problems`, `build_stages`) and full `course_bundle.json` seeding:

1. **Python (`python-zero-to-production`):** [data/courses/python/](file:///home/unknown/Desktop/projects/learning-haven-ui/data/courses/python/)
2. **JavaScript (`javascript-browser-and-async`):** [data/courses/javascript/](file:///home/unknown/Desktop/projects/learning-haven-ui/data/courses/javascript/)
3. **TypeScript (`typescript-type-systems-to-backend`):** [data/courses/typescript/](file:///home/unknown/Desktop/projects/learning-haven-ui/data/courses/typescript/)
4. **Java (`java-oop-jvm-engineering`):** [data/courses/java/](file:///home/unknown/Desktop/projects/learning-haven-ui/data/courses/java/)
5. **Go (`go-systems-and-concurrency`):** [data/courses/go/](file:///home/unknown/Desktop/projects/learning-haven-ui/data/courses/go/)
