import { FromYourCollegeSeries } from '@/components/college/FromYourCollege';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Clock, Lock, ArrowRight, AlertCircle } from 'lucide-react';
import { fetchCatalog } from '@/data/testSeries';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';

function formatDuration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return `${minutes} min`;
}

export default function TestSeriesCatalogPage() {
  const navigate = useNavigate();
  const { data: categories, isLoading, isError, refetch, isFetching } = useQuery({ queryKey: ['test-series-catalog'], queryFn: fetchCatalog });

  return (
    <div className="max-w-5xl mx-auto py-4 sm:py-8 space-y-6 sm:space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">Test Series</h1>
        <p className="text-muted-foreground mt-1 text-sm sm:text-base">
          Exam-style mock tests with negative marking, sectional timing, and full analytics — attempt free tests
          instantly, or unlock a series.
        </p>
      </div>

      <FromYourCollegeSeries />

      {isLoading ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading test series">
          {[1, 2].map((group) => (
            <div key={group} className="rounded-xl border bg-card p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <Skeleton className="h-6 w-44" />
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
              <div className="rounded-xl bg-muted/30 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-2 flex-1">
                    <Skeleton className="h-5 w-52 max-w-full" />
                    <Skeleton className="h-4 w-72 max-w-full" />
                  </div>
                  <Skeleton className="h-5 w-14 rounded-full shrink-0" />
                </div>
                <Skeleton className="h-14 w-full rounded-lg" />
                <Skeleton className="h-14 w-full rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      ) : isError ? (
        <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-8 text-center space-y-3">
          <AlertCircle className="h-6 w-6 text-destructive mx-auto" />
          <p className="text-sm font-medium text-foreground">Couldn&apos;t load test series right now.</p>
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            Try again
          </Button>
        </div>
      ) : !categories?.length ? (
        <p className="text-muted-foreground text-center py-24">No test series are published yet — check back soon.</p>
      ) : (
        <Accordion type="multiple" defaultValue={categories.map((c) => c.id)} className="space-y-4">
          {categories.map((category) => (
            <AccordionItem key={category.id} value={category.id} className="border rounded-xl px-3.5 sm:px-4 bg-card">
              <AccordionTrigger className="hover:no-underline">
                <div className="flex flex-wrap items-center gap-2 text-left text-base sm:text-lg font-semibold min-w-0">
                  {category.iconUrl && <span aria-hidden="true">{category.iconUrl}</span>}
                  <span>{category.name}</span>
                  <Badge variant="outline" className="font-normal text-[11px]">{category.series.length} series</Badge>
                </div>
              </AccordionTrigger>
              <AccordionContent className="space-y-4 pt-2">
                {category.series.map((series) => (
                  <Card key={series.id} className="border-0 shadow-sm bg-muted/30">
                    <CardHeader className="p-4 sm:p-6 pb-3">
                      <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-2.5 sm:gap-3">
                        <div className="min-w-0 flex-1">
                          <CardTitle className="text-base break-words">{series.title} {series.year ? `(${series.year})` : ''}</CardTitle>
                          {series.description && <p className="text-sm text-muted-foreground mt-1">{series.description}</p>}
                        </div>
                        {series.isFree ? <Badge variant="secondary" className="shrink-0">Free</Badge> : <Badge variant="outline" className="shrink-0 tabular-nums">₹{series.price}</Badge>}
                      </div>
                    </CardHeader>
                    <CardContent className="p-4 sm:p-6 pt-0 space-y-2">
                      {series.tests.map((test) => {
                        const locked = !series.isFree && !test.isFree;
                        return (
                          <div key={test.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border bg-background p-3">
                            <div className="min-w-0 flex-1">
                              <p className="font-medium break-words sm:truncate">{test.title}</p>
                              <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-1 mt-1 tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3 shrink-0" /> {formatDuration(test.durationSeconds)}
                                </span>
                                {test.isSectional && <Badge variant="outline" className="py-0 text-[11px]">Sectional</Badge>}
                                {test.isFree && <Badge variant="secondary" className="py-0 text-[11px]">Free</Badge>}
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant={locked ? 'outline' : 'default'}
                              disabled={locked}
                              className="w-full sm:w-auto shrink-0"
                              onClick={() => navigate(`/test-series/tests/${test.id}`)}
                            >
                              {locked ? <><Lock className="mr-1.5 h-3.5 w-3.5" /> Locked</> : <>Start <ArrowRight className="ml-1.5 h-3.5 w-3.5" /></>}
                            </Button>
                          </div>
                        );
                      })}
                    </CardContent>
                  </Card>
                ))}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </div>
  );
}
