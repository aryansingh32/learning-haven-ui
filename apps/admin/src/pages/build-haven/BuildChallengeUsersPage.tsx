import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { buildHavenAdminApi } from '@/services/build-haven.service';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Users, Search, CheckCircle, ArrowRight, ExternalLink, Shield, Loader2, Clock, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

type StatusFilter = 'all' | 'in_progress' | 'pending_review' | 'completed';

function relativeTime(dateStr?: string): string {
  if (!dateStr) return '—';
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMs = now - then;
  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

function truncateUrl(url?: string, maxLen = 35): string {
  if (!url) return '—';
  try {
    const u = new URL(url);
    const short = u.host + u.pathname;
    return short.length > maxLen ? short.slice(0, maxLen) + '…' : short;
  } catch {
    return url.length > maxLen ? url.slice(0, maxLen) + '…' : url;
  }
}

function userInitials(name?: string): string {
  if (!name) return '?';
  return name
    .split(' ')
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function statusBadgeClass(status?: string): string {
  switch (status) {
    case 'completed':
      return 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300';
    case 'in_progress':
      return 'border-blue-500/30 bg-blue-500/15 text-blue-300';
    case 'pending_review':
      return 'border-amber-500/30 bg-amber-500/15 text-amber-300';
    default:
      return 'border-border bg-muted text-muted-foreground';
  }
}

function statusLabel(status?: string): string {
  switch (status) {
    case 'in_progress':
      return 'In Progress';
    case 'pending_review':
      return 'Pending Review';
    case 'completed':
      return 'Completed';
    default:
      return status || '—';
  }
}

/* ------------------------------------------------------------------ */
/*  Page Component                                                    */
/* ------------------------------------------------------------------ */

export default function BuildChallengeUsersPage() {
  const qc = useQueryClient();
  const [selectedChallengeId, setSelectedChallengeId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [passDialog, setPassDialog] = useState<{
    open: boolean;
    enrollmentId: string;
    stageId: string;
    stageLabel: string;
    userName: string;
  }>({ open: false, enrollmentId: '', stageId: '', stageLabel: '', userName: '' });

  /* ---- Challenges list ---- */
  const challengesQuery = useQuery({
    queryKey: ['admin-build-challenges'],
    queryFn: () => buildHavenAdminApi.listChallenges(),
  });

  const challenges = challengesQuery.data?.challenges || [];

  /* ---- Enrollments for selected challenge ---- */
  const enrollmentsQuery = useQuery({
    queryKey: ['admin-build-enrollments', selectedChallengeId, search, statusFilter],
    queryFn: () =>
      buildHavenAdminApi.getEnrollments(selectedChallengeId, {
        ...(search ? { search } : {}),
        ...(statusFilter !== 'all' ? { status: statusFilter } : {}),
      }),
    enabled: Boolean(selectedChallengeId),
    refetchInterval: 15000,
  });

  const allEnrollments = enrollmentsQuery.data?.enrollments || [];

  const enrollments = useMemo(() => {
    const term = search.trim().toLowerCase();
    return allEnrollments.filter((e: any) => {
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (!term) return true;
      const haystack = `${e.user?.full_name || ''} ${e.user?.email || ''} ${e.language || ''} ${e.build_mode || ''}`.toLowerCase();
      return haystack.includes(term);
    });
  }, [allEnrollments, search, statusFilter]);

  /* ---- Manual pass stage mutation ---- */
  const passStage = useMutation({
    mutationFn: ({ enrollmentId, stageId }: { enrollmentId: string; stageId: string }) =>
      buildHavenAdminApi.manualPassStage(enrollmentId, stageId),
    onSuccess: () => {
      toast.success('Stage passed successfully');
      setPassDialog({ open: false, enrollmentId: '', stageId: '', stageLabel: '', userName: '' });
      qc.invalidateQueries({ queryKey: ['admin-build-enrollments', selectedChallengeId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const selectedChallenge = challenges.find((c: any) => c.id === selectedChallengeId);

  /* ---- Derived stats ---- */
  const stats = useMemo(() => {
    const total = enrollments.length;
    const completed = enrollments.filter((e: any) => e.status === 'completed').length;
    const pendingReview = enrollments.filter((e: any) => e.status === 'pending_review').length;
    const inProgress = enrollments.filter((e: any) => e.status === 'in_progress').length;
    return { total, completed, pendingReview, inProgress };
  }, [enrollments]);

  const filterTabs: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'in_progress', label: 'In Progress' },
    { key: 'pending_review', label: 'Pending Review' },
    { key: 'completed', label: 'Completed' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg gradient-primary shrink-0">
            <Users className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Build Challenge Users</h1>
            <p className="text-sm text-muted-foreground">
              Monitor enrolled users, track progress, and manage stage completions.
            </p>
          </div>
        </div>
      </div>

      {/* Challenge load error */}
      {challengesQuery.isError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-red-200">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            Failed to load build challenges.
          </span>
          <Button size="sm" variant="outline" disabled={challengesQuery.isFetching} onClick={() => void challengesQuery.refetch()}>
            {challengesQuery.isFetching ? 'Retrying…' : 'Retry'}
          </Button>
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <Select value={selectedChallengeId} onValueChange={setSelectedChallengeId}>
          <SelectTrigger className="w-full sm:w-[320px]" aria-label="Select a challenge">
            <SelectValue placeholder="Select a challenge…" />
          </SelectTrigger>
          <SelectContent>
            {challengesQuery.isLoading ? (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              </div>
            ) : challengesQuery.isError ? (
              <div className="px-3 py-4 text-sm text-red-200">Could not load challenges</div>
            ) : challenges.length === 0 ? (
              <div className="px-3 py-4 text-sm text-muted-foreground">No challenges found</div>
            ) : (
              challenges.map((c: any) => (
                <SelectItem key={c.id} value={c.id}>
                  <span className="flex items-center gap-2">
                    {c.title}
                    <Badge variant="outline" className="ml-1 text-[10px] capitalize">
                      {c.status}
                    </Badge>
                  </span>
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>

        {selectedChallengeId && (
          <>
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name or email…"
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap gap-1 rounded-md border bg-muted/40 p-1" role="tablist" aria-label="Filter by status">
              {filterTabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === t.key}
                  onClick={() => setStatusFilter(t.key)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    statusFilter === t.key
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Empty state: no challenge selected */}
      {!selectedChallengeId && (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 mb-4">
              <Shield className="h-8 w-8 text-primary" />
            </div>
            <h3 className="text-lg font-semibold">Select a Challenge</h3>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              Choose a build challenge from the dropdown above to view all enrolled users and their
              progress.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Stats summary — hidden on load/error so we never show fake 0/0/0 KPIs */}
      {selectedChallengeId && !enrollmentsQuery.isLoading && !enrollmentsQuery.isError && enrollmentsQuery.data && (
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
          <Card className="border-0 shadow-sm">
            <CardContent className="flex items-center gap-4 p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 border border-primary/25">
                <Users className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold tabular-nums">{stats.total}</p>
                <p className="text-xs text-muted-foreground">Total Enrolled</p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-sm">
            <CardContent className="flex items-center gap-4 p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 border border-blue-500/30">
                <ArrowRight className="h-5 w-5 text-blue-300" />
              </div>
              <div>
                <p className="text-2xl font-bold tabular-nums">{stats.inProgress}</p>
                <p className="text-xs text-muted-foreground">In Progress</p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-sm">
            <CardContent className="flex items-center gap-4 p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 border border-amber-500/30">
                <Clock className="h-5 w-5 text-amber-300" />
              </div>
              <div>
                <p className="text-2xl font-bold tabular-nums">{stats.pendingReview}</p>
                <p className="text-xs text-muted-foreground">Pending Review</p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-sm">
            <CardContent className="flex items-center gap-4 p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30">
                <CheckCircle className="h-5 w-5 text-emerald-300" />
              </div>
              <div>
                <p className="text-2xl font-bold tabular-nums">{stats.completed}</p>
                <p className="text-xs text-muted-foreground">Completed</p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Enrollments table */}
      {selectedChallengeId && (
        <Card className="border-0 shadow-md">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Enrollments
              {selectedChallenge && (
                <span className="ml-2 font-normal text-muted-foreground">
                  — {selectedChallenge.title}
                </span>
              )}
            </CardTitle>
            <CardDescription>
              All users enrolled in this challenge with their current progress and status.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Language</TableHead>
                  <TableHead>Stage</TableHead>
                  <TableHead className="min-w-[120px]">Progress</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Mode</TableHead>
                  <TableHead>Repo / Submission</TableHead>
                  <TableHead>Last Activity</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {enrollmentsQuery.isLoading ? (
                  <TableRow>
                    <TableCell colSpan={9} className="h-32 text-center">
                      <div className="flex flex-col items-center gap-2">
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                        <span className="text-sm text-muted-foreground">Loading enrollments…</span>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : enrollmentsQuery.isError ? (
                  <TableRow>
                    <TableCell colSpan={9} className="h-32 text-center">
                      <div role="alert" className="flex flex-col items-center gap-2">
                        <Shield className="h-6 w-6 text-red-300" />
                        <span className="text-sm text-red-200">
                          Failed to load enrollments. Please try again.
                        </span>
                        <Button size="sm" variant="outline" disabled={enrollmentsQuery.isFetching} onClick={() => void enrollmentsQuery.refetch()}>
                          {enrollmentsQuery.isFetching ? 'Retrying…' : 'Retry'}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : enrollments.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="h-32 text-center">
                      <div className="flex flex-col items-center gap-2">
                        <Users className="h-6 w-6 text-muted-foreground/50" />
                        <span className="text-sm text-muted-foreground">
                          {search || statusFilter !== 'all'
                            ? 'No users match your search or status filter.'
                            : 'No enrollments found for this challenge.'}
                        </span>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  enrollments.map((enrollment: any) => {
                    const currentStage = enrollment.current_stage_number ?? enrollment.current_stage ?? 0;
                    const totalStages = enrollment.total_stages ?? 0;
                    const completedCount = Array.isArray(enrollment.completed_stages)
                      ? enrollment.completed_stages.length
                      : typeof enrollment.completed_stages_count === 'number'
                        ? enrollment.completed_stages_count
                        : null;
                    const progressPct =
                      typeof enrollment.progress_percentage === 'number'
                        ? Math.round(enrollment.progress_percentage)
                        : completedCount !== null && totalStages > 0
                          ? Math.round((completedCount / totalStages) * 100)
                          : 0;
                    const userName = enrollment.user?.full_name || enrollment.user_name || 'Unknown';
                    const avatarUrl = enrollment.user?.avatar_url;
                    const mode = enrollment.build_mode || 'traditional';
                    const actualStageId =
                      enrollment.current_stage_id ||
                      enrollment.active_stage_id ||
                      enrollment.stage_id ||
                      'current';

                    return (
                      <TableRow key={enrollment.id} className="group">
                        {/* User */}
                        <TableCell>
                          <div className="flex items-center gap-3">
                            {avatarUrl ? (
                              <img
                                src={avatarUrl}
                                alt={userName}
                                className="h-8 w-8 rounded-full object-cover"
                              />
                            ) : (
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary border border-primary/30">
                                {userInitials(userName)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-medium truncate">{userName}</div>
                              <div className="text-xs text-muted-foreground truncate">
                                {enrollment.user?.email || ''}
                              </div>
                            </div>
                          </div>
                        </TableCell>

                        {/* Language */}
                        <TableCell>
                          <Badge variant="secondary" className="capitalize text-[11px]">
                            {enrollment.language || '—'}
                          </Badge>
                        </TableCell>

                        {/* Current / Total Stages */}
                        <TableCell>
                          <span className="text-sm font-medium tabular-nums">
                            {currentStage}
                            <span className="text-muted-foreground"> / {totalStages}</span>
                          </span>
                        </TableCell>

                        {/* Progress */}
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Progress value={progressPct} className="h-2 flex-1" />
                            <span className="text-xs font-medium text-muted-foreground w-9 text-right tabular-nums">
                              {progressPct}%
                            </span>
                          </div>
                        </TableCell>

                        {/* Status */}
                        <TableCell>
                          <Badge variant="outline" className={statusBadgeClass(enrollment.status)}>
                            {statusLabel(enrollment.status)}
                          </Badge>
                        </TableCell>

                        {/* Mode */}
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={
                              mode === 'vibe'
                                ? 'border-sky-500/30 bg-sky-500/15 text-sky-300 capitalize'
                                : 'border-blue-500/30 bg-blue-500/15 text-blue-300 capitalize'
                            }
                          >
                            {mode}
                          </Badge>
                        </TableCell>

                        {/* Repo URL */}
                        <TableCell>
                          {enrollment.repo_url ? (
                            <a
                              href={enrollment.repo_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                            >
                              <span className="truncate max-w-[180px] inline-block">
                                {truncateUrl(enrollment.repo_url)}
                              </span>
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>

                        {/* Last Activity */}
                        <TableCell>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {relativeTime(enrollment.updated_at || enrollment.last_activity_at)}
                          </span>
                        </TableCell>

                        {/* Actions */}
                        <TableCell className="text-right">
                          {enrollment.status !== 'completed' && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="opacity-100 sm:opacity-0 transition-opacity sm:group-hover:opacity-100 sm:focus:opacity-100"
                              onClick={() =>
                                setPassDialog({
                                  open: true,
                                  enrollmentId: enrollment.id,
                                  stageId: actualStageId,
                                  stageLabel: currentStage ? `stage #${currentStage}` : 'the current stage',
                                  userName,
                                })
                              }
                            >
                              <CheckCircle className="mr-1.5 h-3.5 w-3.5" />
                              Pass Stage
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Confirmation dialog */}
      <Dialog
        open={passDialog.open}
        onOpenChange={(open) => {
          if (!passStage.isPending) setPassDialog((prev) => ({ ...prev, open }));
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Manually Pass Stage</DialogTitle>
            <DialogDescription>
              Are you sure you want to manually pass {passDialog.stageLabel} for{' '}
              <span className="font-semibold text-foreground">{passDialog.userName}</span>? This
              action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setPassDialog({ open: false, enrollmentId: '', stageId: '', stageLabel: '', userName: '' })}
              disabled={passStage.isPending}
            >
              Cancel
            </Button>
            <Button
              onClick={() =>
                passStage.mutate({
                  enrollmentId: passDialog.enrollmentId,
                  stageId: passDialog.stageId,
                })
              }
              disabled={passStage.isPending}
              className="gradient-primary text-white"
            >
              {passStage.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Processing…
                </>
              ) : (
                <>
                  <CheckCircle className="mr-2 h-4 w-4" />
                  Confirm Pass
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
