import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertCircle, Building2, CheckCircle2, Clock3, GraduationCap, Loader2, Search, Send, XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/shared';
import { useAuth } from '@/context/AuthContext';
import { useCampusMe } from '@/hooks/useCampus';
import {
  cancelCollegeJoinRequest,
  fetchMyJoinRequests,
  lookupCollegeByEmail,
  submitCollegeJoinRequest,
  type CollegeJoinMatch,
  type CollegeJoinRequest,
} from '@/services/campus.service';

const section = 'space-y-4 border-t border-border pt-6 first-of-type:border-t-0 first-of-type:pt-0';

function StatusBadge({ status }: { status: CollegeJoinRequest['status'] }) {
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-success/15 px-2.5 py-0.5 text-xs font-semibold text-success-text">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Approved
      </span>
    );
  }
  if (status === 'denied') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive/15 px-2.5 py-0.5 text-xs font-semibold text-destructive">
        <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Declined
      </span>
    );
  }
  if (status === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
        Cancelled
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-learn/20 px-2.5 py-0.5 text-xs font-semibold text-reward-text">
      <Clock3 className="h-3.5 w-3.5" aria-hidden="true" /> Pending approval
    </span>
  );
}

export default function CollegeSettingsPage({ embedded = false }: { embedded?: boolean }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const me = useCampusMe();
  const [collegeEmail, setCollegeEmail] = useState(user?.email ?? '');
  const [rollNumber, setRollNumber] = useState('');
  const [note, setNote] = useState('');
  const [selectedOrgId, setSelectedOrgId] = useState('');
  const [lookupState, setLookupState] = useState<{
    domain: string;
    matches: CollegeJoinMatch[];
  } | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const requests = useQuery({
    queryKey: ['my-college-join-requests'],
    queryFn: fetchMyJoinRequests,
    retry: false,
  });

  // Auto-lookup college when user types a valid email address.
  useEffect(() => {
    const trimmed = collegeEmail.trim().toLowerCase();
    const at = trimmed.indexOf('@');
    const domain = at > 0 ? trimmed.slice(at + 1) : '';
    if (!/^[^\s@]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(trimmed)) {
      setLookupState(null);
      setLookupError(null);
      setSelectedOrgId('');
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      lookupCollegeByEmail(trimmed)
        .then((res) => {
          if (cancelled) return;
          setLookupState(res);
          setLookupError(null);
          if (res.matches.length === 1) {
            setSelectedOrgId(res.matches[0].orgId);
          } else {
            setSelectedOrgId((prev) => (res.matches.some((m) => m.orgId === prev) ? prev : ''));
          }
        })
        .catch((err: Error) => {
          if (cancelled) return;
          setLookupState({ domain, matches: [] });
          setLookupError(err.message);
        });
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [collegeEmail]);

  const sendRequest = useMutation({
    mutationFn: () =>
      submitCollegeJoinRequest({
        collegeEmail: collegeEmail.trim().toLowerCase(),
        ...(selectedOrgId ? { orgId: selectedOrgId } : {}),
        ...(rollNumber.trim() ? { rollNumber: rollNumber.trim() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: (created) => {
      toast.success(`Request sent to ${created.orgName}`);
      setNote('');
      qc.invalidateQueries({ queryKey: ['my-college-join-requests'] });
      qc.invalidateQueries({ queryKey: ['campus-me'] });
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const cancelRequest = useMutation({
    mutationFn: (id: string) => cancelCollegeJoinRequest(id),
    onSuccess: () => {
      toast.success('Join request cancelled');
      qc.invalidateQueries({ queryKey: ['my-college-join-requests'] });
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(collegeEmail.trim())) {
      toast.error('Enter the college email address provided by your institution.');
      return;
    }
    if ((lookupState?.matches.length ?? 0) > 1 && !selectedOrgId) {
      toast.error('Choose which college you want to send the request to.');
      return;
    }
    sendRequest.mutate();
  }

  return (
    <div className={embedded ? 'space-y-8' : 'mx-auto max-w-2xl space-y-8 pb-20 md:pb-10'}>
      {!embedded && (
        <PageHeader
          tone="test"
          icon={<GraduationCap className="h-5 w-5 text-primary" aria-hidden="true" />}
          title="College access"
          description="Connect your Forge account to your college using your official college email address."
        />
      )}

      <section className={section} aria-labelledby="join-college-h">
        <div className="space-y-1">
          <h2 id="join-college-h" className="font-display text-lg font-semibold flex items-center gap-2 text-foreground">
            <GraduationCap className="h-4 w-4 text-primary" aria-hidden="true" />
            Request access with your college email
          </h2>
          <p className="text-sm text-muted-foreground">
            Enter the official email issued by your college. If your college domain is registered on Forge Campus, your request goes directly to your college&apos;s People queue for batch and course assignment.
          </p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4 max-w-xl">
          <div className="space-y-1.5">
            <Label htmlFor="college-email-input">College-provided email</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <Input
                id="college-email-input"
                type="email"
                required
                value={collegeEmail}
                onChange={(e) => setCollegeEmail(e.target.value)}
                placeholder="student@college.edu"
                className="pl-9"
              />
            </div>
          </div>

          {lookupError && (
            <p className="text-sm text-destructive flex items-center gap-1.5" role="alert">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{lookupError}</span>
            </p>
          )}

          {lookupState && lookupState.matches.length === 0 && !lookupError && (
            <div className="rounded-xl border border-border bg-secondary/40 px-4 py-3 text-sm text-muted-foreground" role="status">
              No active college on Forge Campus currently matches <span className="font-mono font-medium text-foreground">@{lookupState.domain}</span>. Ask your college coordinator to register this email domain in Campus Settings.
            </div>
          )}

          {lookupState && lookupState.matches.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Matched college{lookupState.matches.length > 1 ? 's' : ''} for @{lookupState.domain}
              </p>
              <div className="divide-y divide-border rounded-xl border border-border bg-card">
                {lookupState.matches.map((m) => (
                  <label
                    key={m.orgId}
                    className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      {lookupState.matches.length > 1 && (
                        <input
                          type="radio"
                          name="matched-college"
                          value={m.orgId}
                          checked={selectedOrgId === m.orgId}
                          onChange={() => setSelectedOrgId(m.orgId)}
                        />
                      )}
                      {m.logoUrl ? (
                        <img src={m.logoUrl} alt="" className="h-8 w-8 shrink-0 rounded-lg border border-border object-contain p-0.5" />
                      ) : (
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-xs font-bold text-foreground">
                          <Building2 className="h-4 w-4" aria-hidden="true" />
                        </span>
                      )}
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-foreground">{m.orgName}</span>
                        <span className="block text-xs text-muted-foreground">{m.slug}</span>
                      </span>
                    </span>
                    {m.membershipStatus === 'active' ? (
                      <span className="shrink-0 text-xs font-semibold text-success-text">Already joined</span>
                    ) : m.hasPendingRequest ? (
                      <span className="shrink-0 text-xs font-semibold text-reward-text">Request pending</span>
                    ) : (
                      <span className="shrink-0 text-xs font-semibold text-primary">Ready to request</span>
                    )}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="college-roll-input">Roll / Registration no. (optional)</Label>
              <Input
                id="college-roll-input"
                maxLength={40}
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                placeholder="e.g. 23CS042"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="college-note-input">Note for admin (optional)</Label>
              <Input
                id="college-note-input"
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. CSE Batch 2027, Sec A"
              />
            </div>
          </div>

          <Button
            type="submit"
            disabled={sendRequest.isPending || (lookupState !== null && lookupState.matches.length === 0)}
            className="min-h-11 rounded-full px-6 font-semibold gap-2"
          >
            {sendRequest.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            Send join request
          </Button>
        </form>
      </section>

      {me.colleges.length > 0 && (
        <section className={section} aria-labelledby="active-colleges-h">
          <h2 id="active-colleges-h" className="font-display text-lg font-semibold text-foreground">
            Connected colleges
          </h2>
          <div className="divide-y divide-border rounded-xl border border-border bg-card">
            {me.colleges.map((c) => (
              <div key={c.orgId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold text-foreground truncate">{c.orgName}</p>
                  <p className="text-xs text-muted-foreground">
                    Role: {c.role}{c.rollNumber ? ` · Roll ${c.rollNumber}` : ''}
                  </p>
                </div>
                <Link
                  to="/college"
                  className="inline-flex min-h-9 items-center rounded-full border border-border px-4 text-xs font-semibold text-foreground hover:bg-secondary"
                >
                  Open My College
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className={section} aria-labelledby="requests-history-h">
        <h2 id="requests-history-h" className="font-display text-lg font-semibold text-foreground">
          Your join requests
        </h2>

        {requests.isLoading ? (
          <Skeleton className="h-24 w-full rounded-xl" />
        ) : requests.isError ? (
          <p className="text-sm text-muted-foreground">Could not load your join requests right now.</p>
        ) : (requests.data?.requests.length ?? 0) === 0 ? (
          <p className="text-sm text-muted-foreground">
            No requests submitted yet. Enter your college email above to request access.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {requests.data!.requests.map((r) => (
              <li key={r.id} className="space-y-2 p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-semibold text-foreground break-words">{r.orgName}</p>
                    <p className="text-xs text-muted-foreground break-all">
                      College email: <span className="font-mono text-foreground">{r.collegeEmail}</span>
                      {r.rollNumber ? ` · Roll ${r.rollNumber}` : ''}
                    </p>
                  </div>
                  <StatusBadge status={r.status} />
                </div>

                {r.note && (
                  <p className="text-xs text-muted-foreground">Your note: {r.note}</p>
                )}

                {r.status === 'approved' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground">
                    {r.assignedDepartmentName && (
                      <span className="rounded-full bg-secondary px-2.5 py-0.5 font-medium text-foreground">
                        {r.assignedDepartmentName}
                      </span>
                    )}
                    {r.assignedBatchName && (
                      <span className="rounded-full bg-secondary px-2.5 py-0.5 font-medium text-foreground">
                        {r.assignedBatchName}{r.assignedSectionName ? ` · Sec ${r.assignedSectionName}` : ''}
                      </span>
                    )}
                    {r.assignedCourses.map((c) => (
                      <span key={c.id} className="rounded-full bg-primary/10 px-2.5 py-0.5 font-medium text-primary">
                        {c.title}
                      </span>
                    ))}
                  </div>
                )}

                {r.decisionNote && (
                  <p className="rounded-lg bg-secondary/50 px-3 py-2 text-xs text-foreground">
                    Admin note: {r.decisionNote}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
                  <span>Sent {new Date(r.createdAt).toLocaleDateString()}</span>
                  <div className="flex items-center gap-2">
                    {r.status === 'approved' && (
                      <Link
                        to="/college"
                        className="inline-flex min-h-9 items-center rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground"
                      >
                        Go to My College
                      </Link>
                    )}
                    {r.status === 'pending' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={cancelRequest.isPending}
                        onClick={() => cancelRequest.mutate(r.id)}
                        className="min-h-9 rounded-full px-4 text-xs"
                      >
                        Cancel request
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
