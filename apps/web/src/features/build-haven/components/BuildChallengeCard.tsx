import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Code2, Layers, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BuildDifficultyBadge } from './BuildDifficultyBadge';
import { CourseCoverArt } from '@/components/catalog/CourseCoverArt';

export interface BuildChallengeCardData {
  id: string;
  slug: string;
  title: string;
  description?: string;
  short_tagline?: string;
  thumbnail_url?: string | null;
  difficulty_level?: string;
  supported_languages?: string[];
  stages_count?: number;
  is_free?: boolean;
  available_modes?: ('traditional' | 'vibe')[];
}

export type BuildLayoutMode = 'grid' | 'list' | 'showcase';

function ChallengeCover({
  challenge,
  compact = false,
  className,
}: {
  challenge: BuildChallengeCardData;
  compact?: boolean;
  className?: string;
}) {
  const [imgState, setImgState] = useState<'loading' | 'loaded' | 'error'>('loading');

  return (
    <div className={cn('relative overflow-hidden bg-secondary', className)}>
      <div className="h-full w-full transition-transform duration-200 group-hover:scale-105">
        <CourseCoverArt id={challenge.id} title={challenge.title} label="Build" compact={compact} />
      </div>
      {challenge.thumbnail_url && imgState !== 'error' && (
        <img
          src={challenge.thumbnail_url}
          alt={challenge.title}
          loading="lazy"
          decoding="async"
          onLoad={(e) => {
            if (e.currentTarget.naturalWidth > 0) setImgState('loaded');
            else setImgState('error');
          }}
          onError={() => setImgState('error')}
          className={cn(
            'absolute inset-0 h-full w-full object-cover transition-all duration-200 group-hover:scale-105',
            imgState === 'loaded' ? 'opacity-100' : 'opacity-0'
          )}
        />
      )}
    </div>
  );
}

export function BuildChallengeCard({
  challenge,
  index = 0,
  variant = 'grid',
}: {
  challenge: BuildChallengeCardData;
  index?: number;
  variant?: BuildLayoutMode;
}) {
  const isVibeEnabled = challenge.available_modes?.includes('vibe');
  const langs = challenge.supported_languages ?? [];

  // Compact blueprint row layout (zero nested card clutter)
  if (variant === 'list') {
    return (
      <motion.div
        initial={{ opacity: 0.92, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, delay: Math.min(index, 6) * 0.02, ease: [0.16, 1, 0.3, 1] }}
      >
        <Link
          to={`/projects/${challenge.slug}`}
          aria-label={`Open ${challenge.title}`}
          className="forge-press group flex flex-col sm:flex-row sm:items-center gap-4 py-4 px-2 -mx-2 rounded-2xl transition-colors hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChallengeCover
            challenge={challenge}
            compact
            className="h-14 w-14 shrink-0 rounded-2xl border border-border/60"
          />

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-sans text-base font-semibold leading-6 text-foreground group-hover:text-primary transition-colors">
                {challenge.title}
              </h2>
              {challenge.difficulty_level && (
                <BuildDifficultyBadge difficulty={challenge.difficulty_level} />
              )}
              {challenge.is_free && (
                <span className="rounded-full bg-success/15 px-2.5 py-0.5 text-[13px] leading-4 font-semibold text-success-text">
                  Free
                </span>
              )}
              {isVibeEnabled && (
                <span className="inline-flex items-center gap-1 rounded-full bg-build/10 dark:bg-build/25 px-2.5 py-0.5 text-[13px] leading-4 font-semibold text-build dark:text-career">
                  <Sparkles className="h-3 w-3" aria-hidden="true" /> AI-guided
                </span>
              )}
            </div>
            {(challenge.short_tagline || challenge.description) && (
              <p className="text-sm leading-5 text-muted-foreground line-clamp-1">
                {challenge.short_tagline || challenge.description}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground tabular-nums">
              {challenge.stages_count ? (
                <span className="inline-flex items-center gap-1">
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  {challenge.stages_count} stages
                </span>
              ) : null}
              {langs.length > 0 && (
                <span className="inline-flex items-center gap-1 capitalize">
                  <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {langs.slice(0, 4).join(', ')}
                  {langs.length > 4 ? ` +${langs.length - 4}` : ''}
                </span>
              )}
            </div>
          </div>

          <span className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground transition-opacity group-hover:opacity-90">
            Build <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </Link>
      </motion.div>
    );
  }

  // Editorial alternating split spotlight layout
  if (variant === 'showcase') {
    const reverse = index % 2 === 1;
    return (
      <motion.article
        initial={{ opacity: 0.92, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, delay: Math.min(index, 4) * 0.04, ease: [0.16, 1, 0.3, 1] }}
        className={cn(
          'group overflow-hidden rounded-2xl border border-border bg-card flex flex-col transition-colors hover:border-primary',
          reverse ? 'lg:flex-row-reverse' : 'lg:flex-row'
        )}
      >
        <Link
          to={`/projects/${challenge.slug}`}
          tabIndex={-1}
          aria-hidden="true"
          className="block lg:w-[44%] shrink-0"
        >
          <ChallengeCover
            challenge={challenge}
            className="h-[200px] sm:h-[240px] lg:h-full lg:min-h-[280px] w-full"
          />
        </Link>

        <div className="flex flex-1 flex-col justify-between gap-5 p-6 sm:p-8 min-w-0">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {challenge.difficulty_level && (
                <BuildDifficultyBadge difficulty={challenge.difficulty_level} />
              )}
              {challenge.is_free && (
                <span className="rounded-full bg-success/15 px-2.5 py-0.5 text-[13px] leading-4 font-semibold text-success-text">
                  Free
                </span>
              )}
              {isVibeEnabled && (
                <span className="inline-flex items-center gap-1 rounded-full bg-build/10 dark:bg-build/25 px-2.5 py-0.5 text-[13px] leading-4 font-semibold text-build dark:text-career">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> AI-guided
                </span>
              )}
              {challenge.stages_count ? (
                <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-muted-foreground tabular-nums">
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  {challenge.stages_count} stages
                </span>
              ) : null}
            </div>

            <Link to={`/projects/${challenge.slug}`} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md">
              <h2 className="font-display text-[24px] leading-[30px] sm:text-[28px] sm:leading-[34px] font-bold tracking-[-0.02em] text-foreground group-hover:text-primary transition-colors">
                {challenge.title}
              </h2>
            </Link>

            {(challenge.short_tagline || challenge.description) && (
              <p className="text-base leading-[26px] text-muted-foreground max-w-[60ch]">
                {challenge.description || challenge.short_tagline}
              </p>
            )}

            {langs.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {langs.map((lang) => (
                  <span
                    key={lang}
                    className="rounded-md bg-secondary px-2.5 py-1 text-[13px] leading-4 font-normal capitalize text-foreground"
                  >
                    {lang}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <Link
              to={`/projects/${challenge.slug}`}
              className="forge-press inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-ink-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Start building <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
            {isVibeEnabled && (
              <span className="text-sm text-muted-foreground">Traditional &amp; AI-guided modes</span>
            )}
          </div>
        </div>
      </motion.article>
    );
  }

  // Default: cards grid
  return (
    <motion.div
      initial={{ opacity: 0.94, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, delay: Math.min(index, 6) * 0.02, ease: [0.16, 1, 0.3, 1] }}
      className="h-full"
    >
      <Link
        to={`/projects/${challenge.slug}`}
        aria-label={`Open ${challenge.title}`}
        className={cn(
          'forge-press group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card',
          'transition-colors duration-150 hover:border-primary',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
        )}
      >
        <div className="relative h-[128px] sm:h-[160px] shrink-0 overflow-hidden bg-secondary">
          <ChallengeCover challenge={challenge} className="h-full w-full" />

          <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
            {challenge.difficulty_level && <BuildDifficultyBadge difficulty={challenge.difficulty_level} />}
            {isVibeEnabled && (
              <span className="inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-0.5 text-[13px] leading-4 font-semibold text-foreground border border-border">
                <Sparkles className="h-3 w-3 text-build dark:text-career" aria-hidden="true" /> AI-guided
              </span>
            )}
          </div>
          {challenge.is_free && (
            <span className="absolute right-2.5 top-2.5 rounded-full bg-card px-2.5 py-0.5 text-[13px] leading-4 font-semibold text-success-text border border-border">
              Free
            </span>
          )}
          {challenge.stages_count ? (
            <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-0.5 text-[13px] leading-4 font-semibold text-foreground border border-border tabular-nums">
              <Layers className="h-3 w-3" aria-hidden="true" /> {challenge.stages_count} stages
            </span>
          ) : null}
        </div>

        <div className="flex flex-1 flex-col gap-2 p-4">
          <h2 className="font-sans text-base font-semibold leading-6 text-foreground group-hover:text-primary transition-colors">
            {challenge.title}
          </h2>
          {challenge.short_tagline ? (
            <p className="text-sm leading-5 text-muted-foreground">{challenge.short_tagline}</p>
          ) : challenge.description ? (
            <p className="text-sm leading-5 text-muted-foreground line-clamp-2">{challenge.description}</p>
          ) : null}

          {langs.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1.5">
              {langs.slice(0, 4).map((lang) => (
                <span
                  key={lang}
                  className="rounded-md bg-secondary px-2 py-0.5 text-[13px] leading-4 font-normal capitalize text-foreground"
                >
                  {lang}
                </span>
              ))}
            </div>
          )}

          <span className="mt-auto inline-flex min-h-9 items-center gap-1.5 pt-2 text-sm font-semibold text-primary">
            Start building <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </div>
      </Link>
    </motion.div>
  );
}
