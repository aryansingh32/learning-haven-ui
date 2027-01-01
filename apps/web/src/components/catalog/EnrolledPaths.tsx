import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, LayoutGrid, Rows3 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import { ProgressBar } from '@/components/shared';
import { CourseCoverArt } from './CourseCoverArt';
import { PlayStoreShelf } from './PlayStoreShelf';
import { chapterCount, courseCover, courseDifficulty, type CatalogCourse } from './catalog-utils';

type EnrolledPathsProps = {
  enrollments: any[];
};

function EnrolledCourseCard({
  enrollment,
  onOpen,
  inGrid = false,
}: {
  enrollment: any;
  onOpen: () => void;
  inGrid?: boolean;
}) {
  const course = enrollment.courses as CatalogCourse;
  const [imgFailed, setImgFailed] = useState(false);
  if (!course) return null;

  const cover = courseCover(course);
  const progress = Math.max(0, Math.min(100, Math.round(Number(enrollment.progress_percentage || 0))));
  const difficulty = courseDifficulty(course);
  const chapters = chapterCount(course);

  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'forge-press group flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        inGrid ? 'w-full h-full' : 'w-[276px] sm:w-[296px] shrink-0 snap-start'
      )}
    >
      <div className="flex items-start gap-3.5">
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-secondary border border-border/60">
          {cover && !imgFailed ? (
            <img
              src={cover}
              alt={course.title}
              loading="lazy"
              decoding="async"
              width={56}
              height={56}
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
            />
          ) : (
            <CourseCoverArt id={course.id} title={course.title} compact />
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-0.5">
          <h3 className="font-sans text-base leading-5 font-semibold text-foreground group-hover:text-primary transition-colors line-clamp-2">
            {course.title}
          </h3>
          <p className="text-[13px] text-muted-foreground tabular-nums">
            {[difficulty || 'Beginner', chapters > 0 ? `${chapters} ch` : null].filter(Boolean).join(' · ')}
          </p>
        </div>
      </div>

      <div className="mt-auto space-y-2 pt-1">
        <ProgressBar
          value={progress}
          label={`${course.title} progress`}
          tone="learn"
          height="sm"
          showPercent
        />
        <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-primary">
          {progress >= 100 ? 'Review path' : progress > 0 ? 'Continue' : 'Start chapter 1'}
          <ChevronRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </div>
    </button>
  );
}

/**
 * Play Store–style "Your enrolled paths":
 * - Compact horizontal snap-scroll cards by default to save vertical space.
 * - "View all" toggle expands smoothly into a full grid when the user wants every course visible at once.
 */
export function EnrolledPaths({ enrollments }: EnrolledPathsProps) {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);

  const valid = (enrollments || []).filter((e) => e?.courses);
  if (valid.length === 0) return null;

  const canToggle = valid.length > 2;
  const toggleBtn = canToggle ? (
    <button
      type="button"
      onClick={() => setExpanded((prev) => !prev)}
      aria-expanded={expanded}
      className="forge-press inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {expanded ? (
        <>
          <Rows3 className="h-4 w-4" aria-hidden="true" /> Shelf view
        </>
      ) : (
        <>
          <LayoutGrid className="h-4 w-4" aria-hidden="true" /> View all ({valid.length})
        </>
      )}
    </button>
  ) : null;

  return (
    <AnimatePresence mode="wait" initial={false}>
      {expanded ? (
        <motion.section
          key="enrolled-grid"
          aria-label="Your enrolled paths"
          initial={{ opacity: 0.9, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0.9, y: -4 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-4"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
                Your enrolled paths
              </h2>
              <p className="text-sm text-muted-foreground mt-0.5 tabular-nums">
                {valid.length} active course{valid.length === 1 ? '' : 's'}
              </p>
            </div>
            {toggleBtn}
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {valid.map((enrollment) => (
              <EnrolledCourseCard
                key={enrollment.id}
                enrollment={enrollment}
                inGrid
                onOpen={() => navigate(`/course/${(enrollment.courses as any).slug || enrollment.courses.id}/chapters`)}
              />
            ))}
          </div>
        </motion.section>
      ) : (
        <motion.div
          key="enrolled-shelf"
          initial={{ opacity: 0.9, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0.9, y: -4 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
          <PlayStoreShelf
            title="Your enrolled paths"
            subtitle="Swipe or scroll to pick up any course you started."
            action={toggleBtn}
          >
            {valid.map((enrollment) => (
              <EnrolledCourseCard
                key={enrollment.id}
                enrollment={enrollment}
                onOpen={() => navigate(`/course/${(enrollment.courses as any).slug || enrollment.courses.id}/chapters`)}
              />
            ))}
          </PlayStoreShelf>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
