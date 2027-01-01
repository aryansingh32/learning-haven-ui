import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type CareerItem = {
  id: string;
  title: string;
  salary: string;
  jobs: string;
  skills?: string[];
  image?: string;
  description?: string;
  link?: string;
};

type Props = {
  title: string;
  careers: CareerItem[];
  onCareerClick?: (career: CareerItem) => void;
  onExploreAllClick?: () => void;
};

export function CareerExplorer({ title, careers, onCareerClick, onExploreAllClick }: Props) {
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-display text-section-title font-bold">{title}</h2>
        <Button variant="link" onClick={onExploreAllClick} className="min-h-11 text-primary font-semibold px-1 text-meta shrink-0">
          Explore all <ArrowRight className="w-3.5 h-3.5 ml-1" />
        </Button>
      </div>
      <div className="flex gap-4 overflow-x-auto pb-6 pt-2 snap-x scrollbar-thin">
        {careers.map((career) => (
          <button
            key={career.id}
            type="button"
            onClick={() => onCareerClick?.(career)}
            className={cn(
              'min-w-[260px] max-w-[260px] snap-start rounded-2xl border border-border/75 bg-card p-4 flex flex-col',
              'text-left hover:border-primary/40 hover:shadow-sm transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary group'
            )}
          >
            <h3 className="font-display font-semibold text-base leading-tight group-hover:text-primary transition-colors mb-2">{career.title}</h3>
            {career.description && (
              <p className="text-xs text-muted-foreground line-clamp-2 mb-3">{career.description}</p>
            )}
            
            {career.skills && career.skills.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-auto pt-4 border-t border-border/50">
                {career.skills.slice(0, 3).map((s) => (
                  <span key={s} className="text-[11px] px-2.5 py-1 rounded-md bg-secondary/80 font-medium text-foreground">
                    {s}
                  </span>
                ))}
              </div>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}
