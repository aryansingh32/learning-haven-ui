import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { PlayCircle, Target, Trophy } from 'lucide-react';
import { useLearnCourse } from '@/hooks/useLearnCourse';

export function YourPathSection() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { chapters, completedCount, progressPercent, activeChapter } = useLearnCourse();

  if (!user || !user.career_track) return null;

  // Derive the title based on career_track
  const titles: Record<string, string> = {
    'backend': 'Backend Developer Path',
    'frontend': 'Frontend Developer Path',
    'fullstack': 'Full-Stack Developer Path',
    'dsa': 'DSA & Interview Prep',
  };
  
  const title = titles[user.career_track] || 'Your Personalized Path';
  
  const handleStart = () => {
    if (activeChapter) {
      navigate(`/chapter/${activeChapter.id}`);
    } else if (chapters.length > 0) {
      navigate(`/chapter/${chapters[0].id}`);
    } else {
      navigate('/courses');
    }
  };

  return (
    <section className="rounded-2xl border border-reward/25 bg-gradient-to-br from-reward/[0.08] via-card to-primary/[0.03] p-4 sm:p-6 md:p-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 md:gap-6">
        <div className="flex-1 min-w-0">
          <h2 className="font-display text-xl sm:text-2xl md:text-3xl font-bold text-foreground mb-2">
            {title}
          </h2>
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground mb-4 sm:mb-6">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-reward/10 text-reward-text text-xs font-semibold">
              <Trophy className="w-3.5 h-3.5 text-reward-text" aria-hidden="true" /> Recommended for you
            </span>
            <div className="flex items-center gap-2">
              <div className="w-24 sm:w-32 h-2 bg-secondary rounded-full overflow-hidden">
                <div className="h-full gradient-golden transition-[width] duration-300" style={{ width: `${Math.max(0, Math.min(100, progressPercent))}%` }} />
              </div>
              <span className="font-semibold text-reward-text tabular-nums">{progressPercent}% complete</span>
            </div>
          </div>

          <div className="p-3.5 sm:p-4 rounded-xl bg-card border border-border/75 max-w-md">
            <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-1">Up Next</p>
            <p className="font-semibold text-foreground mb-3 truncate">
              {activeChapter?.title || 'Start your journey'}
            </p>
            <Button onClick={handleStart} variant="reward" className="w-full sm:w-auto font-bold">
              <PlayCircle className="w-4 h-4 mr-2" aria-hidden="true" />
              {completedCount > 0 ? 'Continue Learning' : 'Start First Lesson'}
            </Button>
          </div>
        </div>

        {/* Decorative / Goal side */}
        <div className="hidden md:flex flex-col items-center justify-center p-6 rounded-2xl bg-gradient-to-b from-reward/10 to-transparent border border-reward/25 w-64 shrink-0 text-center">
          <div className="w-16 h-16 rounded-full gradient-golden text-reward-foreground flex items-center justify-center mb-3 shadow-sm">
            <Target className="w-8 h-8" aria-hidden="true" />
          </div>
          <h3 className="font-display font-bold text-foreground mb-1">Keep it up!</h3>
          <p className="text-xs text-muted-foreground">Complete this path to become interview-ready.</p>
        </div>
      </div>
    </section>
  );
}
