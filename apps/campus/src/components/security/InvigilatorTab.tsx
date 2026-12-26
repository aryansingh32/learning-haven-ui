import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { api, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime, Loading } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type {
  AttemptSummary,
  InvigilatorActionRow,
  InvigilatorActionType,
  ProctorMessageRow,
} from './types';

const ACTION_OPTIONS: Array<{ value: InvigilatorActionType; label: string; staffOnly?: boolean }> = [
  { value: 'warning', label: 'Send warning (visible to candidate)' },
  { value: 'room_scan_request', label: 'Manual room-scan request (chat)' },
  { value: 'pause', label: 'Pause attempt' },
  { value: 'resume', label: 'Resume attempt' },
  { value: 'terminate', label: 'Terminate attempt' },
  { value: 'manual_id_check', label: 'Manual ID check log', staffOnly: true },
  { value: 'escalate', label: 'Escalate to incident', staffOnly: true },
  { value: 'note', label: 'Internal note (staff only)', staffOnly: true },
];

export function InvigilatorTab({
  orgId,
  assignmentId,
  canWrite,
}: {
  orgId: string;
  assignmentId: string;
  canWrite: boolean;
}) {
  const qc = useQueryClient();
  const [selectedAttemptId, setSelectedAttemptId] = useState<string>('');
  const [actionType, setActionType] = useState<InvigilatorActionType>('warning');
  const [actionMessage, setActionMessage] = useState('');
  const [evidenceRef, setEvidenceRef] = useState('');
  const [chatBody, setChatBody] = useState('');

  const attemptsQuery = useQuery({
    queryKey: ['security-attempts', orgId, assignmentId],
    queryFn: () =>
      api<{ attempts: AttemptSummary[] }>(`/orgs/${orgId}/security/assignments/${assignmentId}/attempts`),
    enabled: Boolean(assignmentId),
    refetchInterval: 30_000,
  });

  const activeAttemptId = selectedAttemptId || attemptsQuery.data?.attempts[0]?.attemptId || '';

  const actionsQuery = useQuery({
    queryKey: ['security-actions', orgId, activeAttemptId],
    queryFn: () =>
      api<{ actions: InvigilatorActionRow[] }>(`/orgs/${orgId}/security/attempts/${activeAttemptId}/actions`),
    enabled: Boolean(activeAttemptId),
  });

  const messagesQuery = useQuery({
    queryKey: ['security-messages', orgId, activeAttemptId],
    queryFn: () =>
      api<{ messages: ProctorMessageRow[] }>(`/orgs/${orgId}/security/attempts/${activeAttemptId}/messages`),
    enabled: Boolean(activeAttemptId),
  });

  const actionMut = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/security/attempts/${activeAttemptId}/actions`, {
        action: actionType,
        message: actionMessage.trim() || undefined,
        evidenceRef: evidenceRef.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('Invigilator action recorded.');
      setActionMessage('');
      setEvidenceRef('');
      void qc.invalidateQueries({ queryKey: ['security-attempts', orgId, assignmentId] });
      void qc.invalidateQueries({ queryKey: ['security-actions', orgId, activeAttemptId] });
      void qc.invalidateQueries({ queryKey: ['security-messages', orgId, activeAttemptId] });
      void qc.invalidateQueries({ queryKey: ['security-incidents', orgId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const chatMut = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/security/attempts/${activeAttemptId}/messages`, {
        body: chatBody.trim(),
      }),
    onSuccess: () => {
      setChatBody('');
      void qc.invalidateQueries({ queryKey: ['security-messages', orgId, activeAttemptId] });
      void qc.invalidateQueries({ queryKey: ['security-attempts', orgId, assignmentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!assignmentId) {
    return <EmptyState title="Select an assignment">Pick an assignment above to view attempts and interventions.</EmptyState>;
  }
  if (attemptsQuery.isLoading) return <Loading label="Loading attempts…" />;
  if (attemptsQuery.error) return <ErrorNote error={attemptsQuery.error} onRetry={() => void attemptsQuery.refetch()} />;

  const attempts = attemptsQuery.data?.attempts ?? [];
  if (attempts.length === 0) {
    return <EmptyState title="No attempts yet">Attempts started for this assignment will appear here.</EmptyState>;
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="space-y-2 lg:col-span-5">
        <h3 className="text-sm font-semibold">Candidate attempts</h3>
        <div className="max-h-[520px] space-y-2 overflow-y-auto pr-1">
          {attempts.map((a) => {
            const active = a.attemptId === activeAttemptId;
            return (
              <button
                key={a.attemptId}
                type="button"
                onClick={() => setSelectedAttemptId(a.attemptId)}
                className={`min-h-11 w-full rounded-lg border p-3 text-left text-sm transition-colors ${
                  active ? 'border-primary bg-primary/5' : 'bg-card hover:bg-muted/40'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{a.studentName}</span>
                  <div className="flex items-center gap-1">
                    {a.pausedAt && <Badge variant="warning">Paused</Badge>}
                    <Badge variant={a.status === 'in_progress' ? 'success' : 'secondary'}>{a.status}</Badge>
                  </div>
                </div>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  {a.rollNumber ?? a.email} · {a.violationCount} signals · {a.messageCount} msgs · {a.actionCount} actions
                </p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-4 lg:col-span-7">
        {canWrite && (
          <form
            className="space-y-3 rounded-lg border bg-card p-4"
            onSubmit={(e) => {
              e.preventDefault();
              actionMut.mutate();
            }}
          >
            <div className="flex items-center gap-2 font-medium">
              <ShieldAlert className="h-4 w-4" aria-hidden /> Record intervention
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invig-action">Action</Label>
              <select
                id="invig-action"
                value={actionType}
                onChange={(e) => setActionType(e.target.value as InvigilatorActionType)}
                className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
              >
                {ACTION_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invig-msg">Message / note</Label>
              <Textarea
                id="invig-msg"
                value={actionMessage}
                onChange={(e) => setActionMessage(e.target.value)}
                placeholder="Internal notes stay hidden from the candidate."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invig-ref">Evidence reference (optional)</Label>
              <Input
                id="invig-ref"
                value={evidenceRef}
                onChange={(e) => setEvidenceRef(e.target.value)}
                className="min-h-11"
                placeholder="e.g. desk-check-02 or incident code"
              />
            </div>
            <Button type="submit" className="min-h-11" disabled={actionMut.isPending}>
              {actionMut.isPending ? 'Recording…' : 'Execute action'}
            </Button>
          </form>
        )}

        <div className="rounded-lg border bg-card p-4">
          <h3 className="mb-3 text-sm font-semibold">Candidate chat (manual room check &amp; messages)</h3>
          <div className="max-h-56 space-y-2 overflow-y-auto rounded-md border bg-muted/20 p-3">
            {(messagesQuery.data?.messages ?? []).length === 0 ? (
              <p className="text-xs text-muted-foreground">No messages yet for this attempt.</p>
            ) : (
              messagesQuery.data!.messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-md px-3 py-2 text-xs ${
                    m.senderRole === 'invigilator' ? 'bg-primary/10 text-foreground' : 'bg-background border'
                  }`}
                >
                  <p className="font-medium">
                    {m.senderName} ({m.senderRole}) · {formatDateTime(m.createdAt)}
                  </p>
                  <p className="mt-0.5 text-sm">{m.body}</p>
                </div>
              ))
            )}
          </div>
          {canWrite && (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatBody.trim()) return;
                chatMut.mutate();
              }}
            >
              <Input
                aria-label="Message to candidate"
                value={chatBody}
                onChange={(e) => setChatBody(e.target.value)}
                placeholder="Send message to candidate…"
                className="min-h-11"
              />
              <Button type="submit" className="min-h-11 shrink-0" disabled={!chatBody.trim() || chatMut.isPending}>
                <Send className="mr-1.5 h-4 w-4" aria-hidden /> Send
              </Button>
            </form>
          )}
        </div>

        <div className="rounded-lg border bg-card p-4">
          <h3 className="mb-2 text-sm font-semibold">Immutable action log (staff only)</h3>
          {(actionsQuery.data?.actions ?? []).length === 0 ? (
            <p className="text-xs text-muted-foreground">No actions recorded yet.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {actionsQuery.data!.actions.map((act) => (
                <li key={act.id} className="rounded border p-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="outline">{act.action.replace(/_/g, ' ')}</Badge>
                    <span className="text-muted-foreground">{formatDateTime(act.createdAt)}</span>
                  </div>
                  {act.message && <p className="mt-1 text-sm">{act.message}</p>}
                  <p className="mt-0.5 text-muted-foreground">
                    By {act.actorName ?? 'Staff'}{act.evidenceRef ? ` · Ref: ${act.evidenceRef}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
