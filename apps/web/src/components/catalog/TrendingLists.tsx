import { PremiumCourseCard } from './PremiumCourseCard';

type Column = { id: string; title: string };

type Props = {
  columns: Column[];
  courses: any[];
  onCourseClick: (id: string) => void;
  enrollments?: any[];
};

const DIFF_RANK: Record<string, number> = { advanced: 3, hard: 3, intermediate: 2, medium: 2, beginner: 1, easy: 1 };

function rankForColumn(colId: string, courses: any[]): any[] {
  const copy = [...courses];
  if (colId === 'popular') {
    return copy.sort((a, b) => (b.enrolled_count || 0) - (a.enrolled_count || 0));
  }
  if (colId === 'new' || colId === 'recent' || colId === 'hot') {
    return copy.sort((a, b) => (b.chapter_count || 0) - (a.chapter_count || 0));
  }
  if (colId === 'advanced' || colId === 'trending') {
    return copy.sort(
      (a, b) => (DIFF_RANK[String(b.difficulty_level || '').toLowerCase()] || 0) - (DIFF_RANK[String(a.difficulty_level || '').toLowerCase()] || 0)
    );
  }
  if (colId === 'beginner') {
    return copy.sort(
      (a, b) => (DIFF_RANK[String(a.difficulty_level || '').toLowerCase()] || 9) - (DIFF_RANK[String(b.difficulty_level || '').toLowerCase()] || 9)
    );
  }
  return copy;
}

/**
 * Play Store–style "Top charts" multi-column ranked shelf.
 */
export function TrendingLists({ columns, courses, onCourseClick, enrollments = [] }: Props) {
  return (
    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-6">
      {columns.map((col) => {
        const slice = rankForColumn(col.id, courses).slice(0, 4);
        if (slice.length === 0) return null;
        return (
          <div key={col.id} className="space-y-2">
            <h3 className="font-sans text-base font-semibold text-foreground border-b border-border pb-2">
              {col.title}
            </h3>
            <div className="divide-y divide-border/60">
              {slice.map((course, i) => (
                <PremiumCourseCard
                  key={course.id}
                  course={course}
                  index={i}
                  rank={i + 1}
                  variant="ranked"
                  onClick={() => onCourseClick(course.id)}
                  isEnrolled={enrollments.some((e: any) => e.course_id === course.id)}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
