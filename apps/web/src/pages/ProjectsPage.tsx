import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { buildHavenService } from '@/features/build-haven/api/build-haven.service';
import { BuildChallengeCard, type BuildChallengeCardData } from '@/features/build-haven/components/BuildChallengeCard';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Hammer, Search, GitBranch, Terminal, Sparkles, AlertTriangle } from 'lucide-react';
import { useCalmEntrance } from '@/lib/gsap';

const DIFFICULTIES = ['', 'beginner', 'intermediate', 'advanced'] as const;
const LANGUAGES = ['', 'python', 'javascript', 'java', 'go', 'rust', 'c', 'cpp'] as const;

export default function ProjectsPage() {
  const [query, setQuery] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [language, setLanguage] = useState('');
  const pageRef = useRef<HTMLDivElement>(null);
  useCalmEntrance(pageRef, { y: 6, duration: 0.25, stagger: 0.03 });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['build-catalog', difficulty, language],
    queryFn: () =>
      buildHavenService.listChallenges({
        status: 'live',
        ...(difficulty ? { difficulty } : {}),
        ...(language ? { language } : {}),
      }),
  });

  const challenges = useMemo(() => {
    const list = data?.challenges || [];
    const q = query.toLowerCase().trim();
    if (!q) return list;
    return list.filter((item: { title: string; description?: string; short_tagline?: string }) =>
      `${item.title} ${item.description || ''} ${item.short_tagline || ''}`.toLowerCase().includes(q)
    );
  }, [data?.challenges, query]);

  return (
    <div
      ref={pageRef}
      className="mx-auto max-w-7xl space-y-8 pb-20 md:pb-8"
    >
      <section data-app-enter className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/[0.06] via-card to-reward/[0.04] p-5 sm:p-6 md:p-8 shadow-[var(--shadow-card)]">
        <div className="relative z-10 space-y-3">
          <Badge className="border-primary/25 bg-primary/10 text-primary">
            <Hammer className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Build Challenges
          </Badge>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-foreground md:text-4xl">
            Ship real systems. One stage at a time.
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground md:text-base">
            Clone a starter repo, implement each stage locally, push to GitHub, and get instant Docker verification with live test logs inside Forge.
          </p>
          <div className="flex flex-wrap gap-4 pt-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Terminal className="h-3.5 w-3.5 text-primary" /> Git push workflow
            </span>
            <span className="inline-flex items-center gap-1.5">
              <GitBranch className="h-3.5 w-3.5 text-primary" /> Multi-language starters
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Per-stage test runner
            </span>
          </div>
        </div>
      </section>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects (Shell, Redis, Git…)"
            className="pl-10"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={difficulty || 'all'} onValueChange={(v) => setDifficulty(v === 'all' ? '' : v)}>
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="Difficulty" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All levels</SelectItem>
              {DIFFICULTIES.filter(Boolean).map((d) => (
                <SelectItem key={d} value={d} className="capitalize">
                  {d}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={language || 'all'} onValueChange={(v) => setLanguage(v === 'all' ? '' : v)}>
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="Language" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All languages</SelectItem>
              {LANGUAGES.filter(Boolean).map((lang) => (
                <SelectItem key={lang} value={lang} className="capitalize">
                  {lang}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {(difficulty || language || query) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setQuery('');
                setDifficulty('');
                setLanguage('');
              }}
            >
              Clear
            </Button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-[300px] rounded-2xl" />
          ))}
        </div>
      ) : isError ? (
        <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-10 text-center space-y-3">
          <AlertTriangle className="mx-auto h-8 w-8 text-destructive" aria-hidden="true" />
          <p className="font-semibold text-foreground">Couldn't load build challenges right now.</p>
          <p className="text-sm text-muted-foreground">Check your connection and try again.</p>
          <Button variant="outline" onClick={() => void refetch()}>Retry</Button>
        </div>
      ) : challenges.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-12 text-center text-muted-foreground">
          No challenges match your filters. Admins can publish build challenges from the admin panel.
        </div>
      ) : (
        <div className="grid gap-5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          {(challenges as BuildChallengeCardData[]).map((challenge, i) => (
            <BuildChallengeCard key={challenge.id} challenge={challenge} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}
