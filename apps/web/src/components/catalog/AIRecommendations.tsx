import { Compass } from 'lucide-react';
import { PremiumCourseCard } from './PremiumCourseCard';
import { type CatalogCourse } from './catalog-utils';
import { useNavigate } from 'react-router-dom';

type AIRecommendationsProps = {
  recommendations: CatalogCourse[];
};

export function AIRecommendations({ recommendations }: AIRecommendationsProps) {
  const navigate = useNavigate();

  if (!recommendations || recommendations.length === 0) return null;

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
          <Compass className="w-4.5 h-4.5 text-primary" aria-hidden="true" />
        </div>
        <div>
          <h2 className="font-display text-section-title font-bold text-foreground">More paths to explore</h2>
          <p className="text-meta text-muted-foreground mt-0.5">Learning paths you haven&apos;t started yet.</p>
        </div>
      </div>
      
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {recommendations.map((course, i) => (
          <PremiumCourseCard
            key={course.id}
            course={course}
            index={i}
            onClick={() => navigate(`/course/${(course as any).slug || course.id}/chapters`)}
          />
        ))}
      </div>
    </section>
  );
}
