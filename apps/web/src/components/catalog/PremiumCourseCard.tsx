import { useState } from 'react';
import { ArrowRight, BookOpen, Check, Clock, Crown, Tag, Users } from 'lucide-react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { CourseCoverArt } from './CourseCoverArt';
import {
  chapterCount, courseCover, courseDifficulty, courseDuration,
  formatCount, type CatalogCourse,
} from './catalog-utils';

type Props = {
  course: CatalogCourse;
  index?: number;
  rank?: number;
  onClick: () => void;
  variant?: 'vertical' | 'horizontal' | 'feature' | 'ranked';
  className?: string;
  isEnrolled?: boolean;
};

function Cover({ course, compact = false, className }: { course: CatalogCourse; compact?: boolean; className?: string }) {
  const cover = courseCover(course);
  const [failed, setFailed] = useState(false);

  if (cover && !failed) {
    return (
      <img
        src={cover}
        alt={course.title}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={cn('w-full h-full object-cover transition-transform duration-200 group-hover:scale-105', className)}
      />
    );
  }
  return (
    <div className={cn('w-full h-full transition-transform duration-200 group-hover:scale-105', className)}>
      <CourseCoverArt id={course.id} title={course.title} compact={compact} />
    </div>
  );
}

export function PremiumCourseCard({
  course,
  index = 0,
  rank,
  onClick,
  variant = 'vertical',
  className,
  isEnrolled,
}: Props) {
  const difficulty = courseDifficulty(course);
  const duration = courseDuration(course);
  const chapters = chapterCount(course);
  const learners = course.enrolled_count || 0;
  const roadmapStops = Math.min(Math.max(chapters || 3, 2), 4);

  // Derive genuine Coursera-style learning outcomes & importance strictly from the real course record.
  const metaOutcomes = [
    ...(Array.isArray(course.meta?.what_you_learn) ? course.meta.what_you_learn : []),
    ...(Array.isArray(course.meta?.outcomes) ? course.meta.outcomes : []),
  ]
    .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
    .slice(0, 3);

  const skillHints = (
    (Array.isArray(course.meta?.skills) ? course.meta.skills.join(' ') : '') +
    ' ' +
    course.title +
    ' ' +
    (course.description || '')
  )
    .toLowerCase()
    .match(/\b(arrays|strings|graphs|trees|sql|html|css|javascript|typescript|python|java|react|apis|backend|frontend|sliding window|system design|concurrency|networks|algorithms|loops|variables|git|linux|databases)\b/g);
  const uniqueSkills = Array.from(
    new Set([
      ...(Array.isArray(course.meta?.skills) ? course.meta.skills.filter((s) => typeof s === 'string' && s.trim()) : []),
      ...(skillHints || []),
    ])
  ).slice(0, 3);

  const descSentences = (course.description || '')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 16);

  const importanceLine =
    course.meta?.importance?.trim() ||
    descSentences[0] ||
    (chapters > 0
      ? `Structured ${chapters}-chapter path covering ${difficulty ? `${difficulty.toLowerCase()} ` : ''}foundations with interactive checks.`
      : 'Step-by-step guided path with reading, quizzes, and hands-on tasks.');

  const learnPoints =
    metaOutcomes.length > 0
      ? metaOutcomes
      : descSentences.length >= 2
        ? descSentences.slice(0, 2)
        : uniqueSkills.length > 0
          ? uniqueSkills.slice(0, 2).map((sk) => `Core ${sk.replace(/\b\w/g, (m) => m.toUpperCase())} concepts & practice`)
          : chapters > 0
            ? [`${chapters} progressive chapters with quizzes`, 'Guided practice tasks to lock in recall']
            : [];

  // Play Store "Top charts" compact ranked row
  if (variant === 'ranked') {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`Open ${course.title}`}
        className={cn(
          'forge-press group w-full min-h-[68px] flex items-center gap-3.5 py-2.5 px-2 -mx-2 rounded-2xl hover:bg-secondary/60 transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          className
        )}
      >
        {typeof rank === 'number' && (
          <span className="w-5 shrink-0 text-center font-sans text-sm font-semibold text-muted-foreground tabular-nums">
            {rank}
          </span>
        )}
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-secondary border border-border/60">
          <Cover course={course} compact />
        </div>
        <div className="flex-1 min-w-0">
          <h4 className="font-sans text-[15px] leading-5 font-semibold text-foreground group-hover:text-primary transition-colors">
            {course.title}
          </h4>
          <p className="text-[13px] text-muted-foreground mt-0.5 tabular-nums flex flex-wrap items-center gap-x-1.5">
            {difficulty && <span>{difficulty}</span>}
            {chapters > 0 && <span>· {chapters} ch</span>}
            {course.is_premium ? (
              <span className="font-semibold text-reward-text">· Pro</span>
            ) : (
              <span className="font-semibold text-success-text">· Free</span>
            )}
            {isEnrolled && <span className="font-semibold text-primary">· Enrolled</span>}
          </p>
        </div>
      </button>
    );
  }

  // Play Store horizontal shelf feature card (16:10 artwork + compact app-icon footer)
  if (variant === 'feature') {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`Open ${course.title}`}
        className={cn(
          'forge-press group w-[290px] sm:w-[324px] shrink-0 snap-start flex flex-col gap-3 rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          className
        )}
      >
        <div className="relative aspect-[16/9] w-full overflow-hidden rounded-2xl border border-border bg-secondary">
          <Cover course={course} />
          {course.is_premium && (
            <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-learn px-2.5 py-0.5 text-[13px] leading-4 font-semibold text-learn-foreground">
              <Crown className="h-3.5 w-3.5" aria-hidden="true" /> Pro
            </span>
          )}
        </div>
        <div className="flex items-start gap-3 px-0.5">
          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-border/60 bg-secondary">
            <Cover course={course} compact />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-sans text-base leading-5 font-semibold text-foreground group-hover:text-primary transition-colors line-clamp-1">
              {course.title}
            </h3>
            <p className="text-[13px] text-muted-foreground mt-0.5 line-clamp-2 leading-4">
              {importanceLine}
            </p>
            {uniqueSkills.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {uniqueSkills.slice(0, 2).map((sk) => (
                  <span key={sk} className="rounded bg-secondary/90 px-1.5 py-0.5 text-[11px] font-semibold text-foreground capitalize">
                    {sk}
                  </span>
                ))}
              </div>
            )}
            <p className="text-[13px] text-muted-foreground mt-1 tabular-nums flex flex-wrap items-center gap-x-1.5">
              {difficulty && <span>{difficulty}</span>}
              {chapters > 0 && <span>· {chapters} chapters</span>}
              {duration && <span>· {duration}</span>}
              {!course.is_premium && <span className="font-semibold text-success-text">· Free</span>}
              {isEnrolled && <span className="font-semibold text-primary">· Enrolled</span>}
            </p>
          </div>
        </div>
      </button>
    );
  }

  if (variant === 'horizontal') {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`Open ${course.title}`}
        className={cn(
          'forge-press group w-full min-h-14 flex gap-3 py-3 border-b border-border last:border-b-0 hover:text-primary transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          className
        )}
      >
        <div className="w-[72px] h-[54px] shrink-0 rounded-xl overflow-hidden bg-secondary">
          <Cover course={course} compact />
        </div>
        <div className="flex-1 min-w-0">
          <h4 className="text-base leading-6 font-semibold text-foreground group-hover:text-primary transition-colors">
            {course.title}
          </h4>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5 text-sm text-muted-foreground tabular-nums">
            {difficulty && <span>{difficulty}</span>}
            {chapters > 0 && <span>{chapters} chapters</span>}
          </div>
        </div>
      </button>
    );
  }

  return (
    <motion.article
      initial={{ opacity: 0.94, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, delay: Math.min(index, 6) * 0.015, ease: 'easeOut' }}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      tabIndex={0}
      role="button"
      aria-label={`Open ${course.title}`}
      className={cn(
        'forge-press group flex h-full flex-col rounded-2xl border border-border bg-card overflow-hidden cursor-pointer',
        'hover:border-primary transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className
      )}
    >
      <div className="relative aspect-[16/9] overflow-hidden bg-secondary">
        <Cover course={course} />
        {course.is_premium && (
          <div className="absolute top-2.5 right-2.5 flex flex-col items-end gap-1">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-learn text-learn-foreground text-[13px] leading-4 font-semibold">
              <Crown className="w-3.5 h-3.5" aria-hidden="true" /> Pro
            </span>
            {course.is_individually_purchasable && course.price && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-card text-foreground text-[13px] leading-4 font-semibold border border-border tabular-nums">
                <Tag className="w-3 h-3 text-primary" aria-hidden="true" />
                {`₹${(course.price / 100).toLocaleString('en-IN')}`}
              </span>
            )}
          </div>
        )}
        {difficulty && (
          <span className="absolute bottom-2.5 left-2.5 rounded-full bg-card px-2.5 py-0.5 border border-border text-[13px] leading-4 font-semibold text-foreground">
            {difficulty}
          </span>
        )}
      </div>

      <div className="p-4 flex flex-col flex-1 gap-2">
        <div className="flex items-start gap-2.5">
          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-border/60 bg-secondary">
            <Cover course={course} compact />
          </div>
          <h3 className="font-sans font-semibold text-base leading-5 text-foreground group-hover:text-primary transition-colors pt-0.5">
            {course.title}
          </h3>
        </div>
        <p className="text-sm leading-5 text-muted-foreground line-clamp-2">{importanceLine}</p>

        {learnPoints.length > 0 && (
          <div className="space-y-1 pt-1 border-t border-border/60">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              What you&apos;ll learn
            </p>
            <ul className="space-y-1">
              {learnPoints.slice(0, 2).map((pt) => (
                <li key={pt} className="flex items-start gap-1.5 text-[13px] leading-4 text-foreground/90">
                  <Check className="h-3.5 w-3.5 shrink-0 text-success-text mt-[1px]" aria-hidden="true" />
                  <span className="line-clamp-2">{pt}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground pt-1 tabular-nums">
          {chapters > 0 && (
            <span className="inline-flex items-center gap-1"><BookOpen className="w-3.5 h-3.5" aria-hidden="true" /> {chapters} chapters</span>
          )}
          {duration && (
            <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" aria-hidden="true" /> {duration}</span>
          )}
          {learners > 0 && (
            <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" aria-hidden="true" /> {formatCount(learners)}</span>
          )}
        </div>
        {uniqueSkills.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {uniqueSkills.map((sk) => (
              <span key={sk} className="rounded-md bg-secondary/80 px-2 py-0.5 text-[12px] font-semibold text-foreground capitalize">
                {sk}
              </span>
            ))}
          </div>
        )}
        {/* Mini visual roadmap spine preview */}
        <div className="flex items-center gap-1 pt-1" aria-hidden="true">
          {Array.from({ length: roadmapStops }).map((_, sIdx) => (
            <div key={sIdx} className="flex items-center flex-1 last:flex-none">
              <span
                className={cn(
                  'h-2 w-2 rounded-full shrink-0',
                  sIdx === 0 ? 'bg-learn' : sIdx === roadmapStops - 1 && isEnrolled ? 'bg-success' : 'bg-border'
                )}
              />
              {sIdx < roadmapStops - 1 && <span className="h-0.5 flex-1 bg-border/80 mx-1 rounded-full" />}
            </div>
          ))}
        </div>
        <span className="mt-auto inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-primary pt-2">
          {isEnrolled
            ? 'Continue learning'
            : (course.is_individually_purchasable && course.price)
              ? `Buy ₹${(course.price / 100).toLocaleString('en-IN')}`
              : 'Start learning'}
          <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </div>
    </motion.article>
  );
}
