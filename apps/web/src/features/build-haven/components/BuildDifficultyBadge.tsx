import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { difficultyTone, normalizeDifficulty } from './utils';

const toneClass: Record<ReturnType<typeof difficultyTone>, string> = {
  easy: 'border-transparent bg-card text-success-text',
  medium: 'border-transparent bg-card text-reward-text',
  hard: 'border-transparent bg-card text-error',
  neutral: 'border-border bg-card text-muted-foreground',
};

export function BuildDifficultyBadge({
  difficulty,
  className,
}: {
  difficulty?: string | null;
  className?: string;
}) {
  if (!difficulty) return null;
  const tone = difficultyTone(difficulty);
  return (
    <Badge variant="outline" className={cn('rounded-full border border-border text-[13px] leading-4 font-semibold capitalize px-2.5 py-0.5', toneClass[tone], className)}>
      {normalizeDifficulty(difficulty)}
    </Badge>
  );
}
