import { FromYourCollegeSeries } from '@/components/college/FromYourCollege';
import { motion, useReducedMotion } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Clock, Lock, ArrowRight, AlertCircle, ClipboardList } from 'lucide-react';
import { fetchCatalog } from '@/data/testSeries';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader, EmptyState } from '@/components/shared';
import { usePageCms } from '@/hooks/usePageCms';
import { FADE_UP_PROPS, MOTION_DURATION, MOTION_EASE } from '@/lib/motion';
import { useCheckout } from '@/features/checkout/CheckoutProvider';

function formatDuration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return `${minutes} min`;
}

export default function TestSeriesCatalogPage() {
  const navigate = useNavigate();
  const checkout = useCheckout();
  const reduce = useReducedMotion();
  const { content: testCms } = usePageCms('practice_and_tests', {
    testSeriesTitle: 'Test series',
    testSeriesDescription:
      'Exam-style mock tests with sectional timing and analytics. Attempt free tests right away, or unlock a series.',
  });
  const { data: categories, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['test-series-catalog'],
    queryFn: fetchCatalog,
  });

  return (
    <div className="w-full max-w-[1560px] mx-auto space-y-6 pb-12 md:pb-10">
      <PageHeader
        tone="test"
        icon={<ClipboardList className="h-5 w-5 text-primary" aria-hidden="true" />}
        title={testCms.testSeriesTitle}
        description={testCms.testSeriesDescription}
      />

      <FromYourCollegeSeries />

      {isLoading ? (
        <div className="space-y-6" aria-busy="true" aria-label="Loading test series">
          <Skeleton className="h-8 w-52" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : isError ? (
        <motion.div
          role="alert"
          initial={reduce ? false : FADE_UP_PROPS.initial}
          animate={FADE_UP_PROPS.animate}
          transition={FADE_UP_PROPS.transition}
          className="border-y border-border py-8 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-error shrink-0" aria-hidden="true" />
            <p className="text-base text-foreground">Could not load test series right now.</p>
          </div>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="forge-press inline-flex min-h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-foreground hover:bg-secondary disabled:opacity-60"
          >
            Try again
          </button>
        </motion.div>
      ) : !categories?.length ? (
        <motion.div
          initial={reduce ? false : FADE_UP_PROPS.initial}
          animate={FADE_UP_PROPS.animate}
          transition={FADE_UP_PROPS.transition}
        >
          <EmptyState
            icon={<ClipboardList className="h-5 w-5" aria-hidden="true" />}
            title="No test series published yet"
            description="New timed mock tests appear here when published. In the meantime, practice coding problems in the judge."
            actionLabel="Open practice"
            actionTo="/topics"
          />
        </motion.div>
      ) : (
        <div className="space-y-10">
          {categories.map((category, idx) => (
            <motion.section
              key={category.id}
              aria-label={category.name}
              initial={reduce || idx === 0 ? false : { opacity: 0, y: 10 }}
              whileInView={idx === 0 ? undefined : { opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: MOTION_DURATION.overlay, ease: MOTION_EASE.out }}
              className="space-y-6"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
                <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground">
                  {category.name}
                </h2>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {category.series.length} {category.series.length === 1 ? 'series' : 'series'}
                </span>
              </div>

              <div className="space-y-8">
                {category.series.map((series) => (
                  <div key={series.id} className="space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-sans text-base leading-6 font-semibold text-foreground">
                          {series.title} {series.year ? `(${series.year})` : ''}
                        </h3>
                        {series.description && (
                          <p className="text-sm text-muted-foreground mt-0.5 max-w-[68ch]">{series.description}</p>
                        )}
                      </div>
                      <span className="text-sm font-semibold text-foreground tabular-nums shrink-0">
                        {series.isFree ? 'Free' : `₹${series.price}`}
                      </span>
                    </div>

                    <ul className="divide-y divide-border border-t border-border">
                      {series.tests.map((test) => {
                        const locked = !series.isFree && !test.isFree;
                        return (
                          <li key={test.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="text-base leading-6 font-semibold text-foreground">{test.title}</p>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  {formatDuration(test.durationSeconds)}
                                </span>
                                {test.isSectional && <span>Sectional</span>}
                                {test.isFree && <span className="text-success-text font-semibold">Free</span>}
                              </div>
                            </div>

                            {locked ? (
                              <button
                                type="button"
                                onClick={() => checkout.open()}
                                className="forge-press inline-flex min-h-11 w-full sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-full border border-border px-5 text-sm font-semibold text-primary hover:bg-secondary transition-colors"
                              >
                                <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Unlock series
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => navigate(`/test-series/tests/${test.id}`)}
                                className="forge-press group inline-flex min-h-11 w-full sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-full bg-ink px-5 text-sm font-semibold text-ink-foreground hover:opacity-90 transition-opacity"
                              >
                                Start <ArrowRight className="h-4 w-4 transition-transform duration-150 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </motion.section>
          ))}
        </div>
      )}
    </div>
  );
}
