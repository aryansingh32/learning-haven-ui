import { useParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Trophy, ArrowRight, Share2, Clock, Zap, CheckCircle2, Target, GraduationCap, AlertCircle } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { fetchPhases, fetchPhaseChapters } from '@/data/chapters';
import { useAuth } from '@/context/AuthContext';
import { Skeleton } from '@/components/ui/skeleton';

export default function PhaseCompletionPage() {
  const { phaseId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const { data: serverPhases, isLoading, isError, refetch } = useQuery({
    queryKey: ['learn-phases'],
    queryFn: async () => {
      const courses = await fetchPhases();
      return Array.isArray(courses) ? courses : [];
    },
    staleTime: 60_000,
  });
  const phases = serverPhases || [];

  const currentIndex = phases.findIndex((p: any) => p.id === phaseId);
  const phase = currentIndex >= 0 ? phases[currentIndex] : undefined;
  const nextPhase = currentIndex >= 0 ? phases[currentIndex + 1] : undefined;
  const userName = (user as any)?.full_name?.split(' ')[0] || 'Learner';
  const totalMinutes = (phase?.course_items || []).reduce((sum: number, m: any) => sum + (m.est_minutes || 15), 0);
  const missionsTotal = phase?.item_count || 0;
  const celebrationMeta = phase?.celebration;

  // Real per-user progress for this phase — sum of completed learning steps
  // across its chapters.
  const { data: phaseChapters } = useQuery({
    queryKey: ['learn-chapters', phase?.id],
    queryFn: () => fetchPhaseChapters(phase.id),
    enabled: Boolean(phase?.id),
  });
  const chapterList = (phaseChapters as any)?.chapters || [];
  const stepsCompleted = chapterList.reduce((sum: number, ch: any) => sum + (ch.completed_steps || 0), 0);

  const shareText = `I just completed "${phase?.title || 'a course'}" on Forge!\n\n${missionsTotal} chapters, ${stepsCompleted} steps completed.\n\n#SoftwareEngineering #CodingJourney #LearningInPublic`;

  // Completion moment keeps the spectrum heat bar as a deliberate celebratory signal.

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto space-y-6 py-4" aria-busy="true">
        <h1 className="sr-only">Loading course completion</h1>
        <Skeleton className="h-56 w-full rounded-3xl" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="max-w-2xl mx-auto py-12">
        <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-8 text-center space-y-3">
          <AlertCircle className="h-6 w-6 text-destructive mx-auto" aria-hidden="true" />
          <h1 className="font-display text-lg font-bold text-foreground">Couldn&apos;t load course summary</h1>
          <button
            type="button"
            onClick={() => void refetch()}
            className="px-4 py-2 rounded-xl border border-border bg-background text-sm font-medium hover:bg-secondary"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!phase) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center space-y-3">
        <h1 className="font-display text-xl font-bold text-foreground">Course not found</h1>
        <p className="text-sm text-muted-foreground">This completion summary doesn&apos;t match a published course.</p>
        <button
          type="button"
          onClick={() => navigate('/courses')}
          className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90"
        >
          Back to courses
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 py-4 pb-20 md:pb-8">
      {/* Celebration Hero — completion moment keeps the spectrum heat bar */}
      <div className="relative rounded-3xl overflow-hidden gradient-golden text-center text-reward-foreground shadow-[var(--shadow-card-hover)]">
        <div aria-hidden="true" className="forge-heat-rail h-2 w-full" />
        <div className="p-7 sm:p-12">
        <motion.div
          initial={{ scale: 0.94, opacity: 0.85 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
          className="relative z-10"
        >
          <div className="w-16 h-16 sm:w-20 sm:h-20 mx-auto rounded-full bg-reward-foreground/10 text-reward-foreground flex items-center justify-center mb-4 ring-4 ring-reward-foreground/10">
            <Trophy className="w-8 h-8 sm:w-10 sm:h-10" aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight mb-2">Phase Complete!</h1>
          <p className="text-lg sm:text-xl font-bold text-reward-foreground/95 mb-1">{phase.title}</p>
          <p className="text-sm text-reward-foreground/80">Congratulations, {userName}! You&apos;ve mastered this course.</p>
        </motion.div>
        </div>
      </div>

      {/* Stats Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { icon: CheckCircle2, label: 'Chapters', value: `${missionsTotal}`, tone: 'text-primary' },
          { icon: Target, label: 'Steps Completed', value: `${stepsCompleted}+`, tone: 'text-primary' },
          { icon: Zap, label: 'XP Earned', value: `${celebrationMeta?.xp ?? (missionsTotal * 100)}`, tone: 'text-reward-text' },
          { icon: Clock, label: 'Time Spent', value: `~${Math.round(totalMinutes / 60)}h`, tone: 'text-primary' },
        ].map((stat) => (
          <div
            key={stat.label}
            className="card-glass rounded-2xl p-4 text-center"
          >
            <stat.icon className={`w-5 h-5 ${stat.tone} mx-auto mb-2`} aria-hidden="true" />
            <p className="font-display text-2xl font-bold text-foreground tabular-nums">{stat.value}</p>
            <p className="text-[11px] text-muted-foreground">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* LinkedIn Share Card */}
      <div className="card-glass rounded-2xl p-5 sm:p-6">
        <h3 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2">
          <Share2 className="w-4 h-4 text-primary" aria-hidden="true" />
          Share Your Achievement
        </h3>
        <div className="bg-secondary/50 rounded-xl p-4 border border-border/50 mb-4">
          <p className="text-xs text-foreground whitespace-pre-line">{shareText}</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(shareText);
                toast.success('Caption copied. Paste it into your post.');
              } catch {
                toast.error('Could not copy caption.');
              }
            }}
            className="w-full sm:w-auto px-6 py-3 border border-border rounded-xl font-bold text-sm hover:bg-secondary transition-colors"
          >
            Copy caption
          </button>
          <button
            onClick={async () => {
              // share-offsite only accepts a URL, so the caption is copied to the
              // clipboard first — otherwise the text shown above is never posted.
              try {
                await navigator.clipboard.writeText(shareText);
                toast.success('Caption copied. Paste it into your LinkedIn post.');
              } catch {
                /* clipboard can be blocked; still open the composer */
              }
              window.open(
                `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(shareText)}`,
                '_blank',
                'noopener,noreferrer'
              );
            }}
            className="w-full sm:w-auto px-6 py-3 bg-primary text-primary-foreground rounded-xl font-bold text-sm hover:bg-primary/90 transition-colors"
          >
            Share on LinkedIn
          </button>
        </div>
      </div>

      {/* Next Phase CTA */}
      {nextPhase ? (
        <div className="card-glass rounded-2xl p-5 sm:p-6">
          <h3 className="text-lg font-bold text-foreground mb-1">Ready for the next challenge?</h3>
          <p className="text-sm text-muted-foreground mb-4">{nextPhase.title}: {nextPhase.description}</p>
          <button
            onClick={() => navigate(`/course/${(nextPhase as any).slug || nextPhase.id}/chapters`)}
            className="w-full sm:w-auto px-6 py-3 gradient-golden text-reward-foreground rounded-xl font-bold text-sm shadow-sm hover:opacity-95 transition-opacity"
          >
            Start {nextPhase.title} <ArrowRight className="inline-block ml-2 w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="card-glass rounded-2xl p-5 sm:p-6 text-center">
          <h3 className="text-lg font-bold text-foreground mb-1 flex items-center justify-center gap-2">
            <GraduationCap className="w-5 h-5 text-orange-500" aria-hidden="true" />
            Course Complete!
          </h3>
          <p className="text-sm text-muted-foreground mb-4">You&apos;ve completed every published course in Forge.</p>
          <button
            onClick={() => navigate('/certificates')}
            className="px-6 py-3 gradient-golden text-reward-foreground rounded-xl font-bold text-sm shadow-sm hover:opacity-95 transition-opacity"
          >
            View Your Certificate
          </button>
        </div>
      )}
    </div>
  );
}
