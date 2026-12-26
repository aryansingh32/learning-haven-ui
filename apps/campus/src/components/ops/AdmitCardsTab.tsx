import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, IdCard, Printer, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { api, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { OpsSkeleton } from './OpsPrimitives';
import type { AdmitCardRow, OpsOptions } from './types';

export function AdmitCardsTab({
  orgId,
  options,
  canWrite,
}: {
  orgId: string;
  options: OpsOptions;
  canWrite: boolean;
}) {
  const qc = useQueryClient();
  const [assignmentId, setAssignmentId] = useState(options.assignments[0]?.id ?? '');
  const [previewCard, setPreviewCard] = useState<AdmitCardRow | null>(null);

  const cardsQuery = useQuery({
    queryKey: ['ops-admit-cards', orgId, assignmentId],
    queryFn: () => api<AdmitCardRow[]>(`/orgs/${orgId}/ops/assignments/${assignmentId}/admit-cards`),
    enabled: Boolean(assignmentId),
  });

  const generateMutation = useMutation({
    mutationFn: (regenerate: boolean) =>
      post<{ totalEligible: number; generated: number; updated: number }>(
        `/orgs/${orgId}/ops/assignments/${assignmentId}/admit-cards/generate`,
        { regenerate }
      ),
    onSuccess: (res) => {
      toast.success(`Admit cards ready: ${res.generated} issued, ${res.updated} updated (${res.totalEligible} eligible).`);
      void qc.invalidateQueries({ queryKey: ['ops-admit-cards', orgId, assignmentId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Generation failed.'),
  });

  const revokeMutation = useMutation({
    mutationFn: (cardId: string) => post(`/orgs/${orgId}/ops/assignments/${assignmentId}/admit-cards/${cardId}/revoke`, {}),
    onSuccess: () => {
      toast.success('Admit card revoked.');
      void qc.invalidateQueries({ queryKey: ['ops-admit-cards', orgId, assignmentId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Revoke failed.'),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-end sm:justify-between print:hidden">
        <div className="space-y-1.5 flex-1 max-w-xl">
          <Label htmlFor="adm-assign">Select Assignment</Label>
          <select
            id="adm-assign"
            value={assignmentId}
            onChange={(e) => setAssignmentId(e.target.value)}
            className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="">Choose assignment…</option>
            {options.assignments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title} ({a.batchName})
              </option>
            ))}
          </select>
        </div>

        {canWrite && assignmentId && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => generateMutation.mutate(false)}
              disabled={generateMutation.isPending}
            >
              <Sparkles className="mr-2 h-4 w-4" />
              Issue Missing
            </Button>
            <Button
              type="button"
              className="min-h-11"
              onClick={() => generateMutation.mutate(true)}
              disabled={generateMutation.isPending}
            >
              <IdCard className="mr-2 h-4 w-4" />
              Sync &amp; Reissue Seats
            </Button>
          </div>
        )}
      </div>

      {!assignmentId ? (
        <EmptyState title="Select an assignment">Issue printable hall tickets with verification codes and seat assignments.</EmptyState>
      ) : cardsQuery.isLoading ? (
        <OpsSkeleton />
      ) : cardsQuery.error ? (
        <ErrorNote error={cardsQuery.error} onRetry={() => void cardsQuery.refetch()} />
      ) : !cardsQuery.data?.length ? (
        <EmptyState title="No admit cards issued yet">
          Click Issue Missing to generate hall tickets for all eligible students in this exam.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card print:hidden">
          <table className="w-full min-w-[780px] text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Card No.</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Room &amp; Seat</th>
                <th className="px-4 py-3">Verification Code</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {cardsQuery.data.map((card) => (
                <tr key={card.id} className="hover:bg-muted/20">
                  <td className="px-4 py-3 font-mono text-xs font-semibold tabular-nums">{card.cardNumber}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{card.fullName ?? card.email}</div>
                    <div className="text-xs text-muted-foreground">{card.rollNumber ?? card.email}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div>{card.roomLabel ?? 'TBA'}</div>
                    <div className="font-mono text-muted-foreground">{card.seatNumber ? `Seat ${card.seatNumber}` : 'Unseated'}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{card.verificationCode}</td>
                  <td className="px-4 py-3">
                    <Badge variant={card.revokedAt ? 'destructive' : 'success'}>{card.revokedAt ? 'Revoked' : 'Active'}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-11"
                        onClick={() => setPreviewCard(card)}
                        aria-label={`Print admit card for ${card.fullName ?? card.email}`}
                      >
                        <Printer className="mr-1.5 h-3.5 w-3.5" />
                        Print View
                      </Button>
                      {canWrite && !card.revokedAt && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="min-h-11 text-destructive"
                          onClick={() => revokeMutation.mutate(card.id)}
                          aria-label={`Revoke admit card ${card.cardNumber}`}
                        >
                          <Ban className="mr-1 h-3.5 w-3.5" />
                          Revoke
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Printable Admit Card Dialog */}
      <Dialog open={Boolean(previewCard)} onOpenChange={(o) => !o && setPreviewCard(null)}>
        <DialogContent className="sm:max-w-xl print:border-0 print:shadow-none">
          <DialogHeader className="print:hidden">
            <DialogTitle>Printable Admit Card</DialogTitle>
            <DialogDescription>Verify details and print or save as PDF for distribution.</DialogDescription>
          </DialogHeader>
          {previewCard && (
            <article
              id="printable-admit-card"
              className="rounded-lg border-2 border-foreground/80 bg-white p-6 text-slate-900 space-y-5 print:border-black"
            >
              <header className="flex flex-wrap items-start justify-between gap-2 border-b pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Official Examination Hall Ticket</p>
                  <h3 className="text-xl font-bold">{previewCard.orgName}</h3>
                </div>
                <div className="text-right font-mono text-xs">
                  <div className="font-bold">{previewCard.cardNumber}</div>
                  <div className="text-slate-600">Code: {previewCard.verificationCode}</div>
                </div>
              </header>

              <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs uppercase text-slate-500">Candidate Name</dt>
                  <dd className="font-semibold">{previewCard.fullName ?? previewCard.email}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase text-slate-500">Roll Number</dt>
                  <dd className="font-mono font-semibold">{previewCard.rollNumber ?? '—'}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs uppercase text-slate-500">Examination</dt>
                  <dd className="font-semibold">{previewCard.assignmentTitle}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase text-slate-500">Exam Window</dt>
                  <dd className="tabular-nums">
                    {formatDateTime(previewCard.opensAt)} – {formatDateTime(previewCard.closesAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase text-slate-500">Issued At</dt>
                  <dd className="tabular-nums">{formatDateTime(previewCard.issuedAt)}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase text-slate-500">Centre &amp; Room</dt>
                  <dd className="font-medium">{previewCard.roomLabel ?? 'To be announced'}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase text-slate-500">Seat Number</dt>
                  <dd className="font-mono text-lg font-bold tabular-nums">{previewCard.seatNumber ?? 'TBA'}</dd>
                </div>
              </dl>

              <footer className="flex flex-wrap items-end justify-between gap-4 border-t pt-4 text-xs text-slate-600">
                <p>Bring this admit card and a valid college photo ID card. Report 20 minutes early.</p>
                <div className="border-t border-slate-400 pt-1 text-center w-36">Invigilator Signature</div>
              </footer>
            </article>
          )}
          <DialogFooter className="print:hidden">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setPreviewCard(null)}>
              Close
            </Button>
            <Button type="button" className="min-h-11" onClick={() => window.print()}>
              <Printer className="mr-2 h-4 w-4" />
              Print Card
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
