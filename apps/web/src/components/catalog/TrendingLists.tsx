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
  if (colId === 'new') {
    return copy.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  }
  if (colId === 'advanced') {
    return copy.sort(
      (a, b) => (DIFF_RANK[String(b.difficulty_level || '').toLowerCase()] || 0) - (DIFF_RANK[String(a.difficulty_level || '').toLowerCase()] || 0)
    );
  }
  return copy;
}

export function TrendingLists({ columns, courses, onCourseClick, enrollments = [] }: Props) {
  return (
    <div className="grid md:grid-cols-3 gap-4">
      {columns.map((col) => {
        const slice = rankForColumn(col.id, courses).slice(0, 4);
        if (slice.length === 0) return null;
        return (
          <div key={col.id} className="rounded-xl border border-border/60 bg-card p-4">
            <h3 className="font-display text-card-title font-bold mb-3">
              {col.title}
            </h3>
            <div className="space-y-2">
              {slice.map((course, i) => (
                <PremiumCourseCard
                  key={course.id}
                  course={course}
                  index={i}
                  variant="horizontal"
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
