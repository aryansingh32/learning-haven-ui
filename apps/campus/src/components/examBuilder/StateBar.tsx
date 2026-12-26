import { useState } from 'react';
import { Archive, BookmarkPlus, CheckCircle2, Copy, Play, RotateCcw, Send, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { formatDateTime } from '@/components/common';
import { STATE_META, STATE_ORDER, type ExamDetail, type ExamState } from './types';

const NEXT_ACTIONS: Record<ExamState, Array<{ to: ExamState; label: string; approval?: boolean; variant?: 'default' | 'outline' | 'destructive'; icon: typeof Send }>> = {
  draft: [
    { to: 'in_review', label: 'Submit for review', icon: Send },
    { to: 'archived', label: 'Archive', variant: 'outline', icon: Archive },
  ],
  in_review: [
    { to: 'scheduled', label: 'Approve & Schedule', approval: true, icon: ShieldCheck },
    { to: 'published', label: 'Approve & Publish', approval: true, icon: CheckCircle2 },
    { to: 'draft', label: 'Return to draft', variant: 'outline', icon: RotateCcw },
    { to: 'archived', label: 'Archive', variant: 'outline', icon: Archive },
  ],
  scheduled: [
    { to: 'published', label: 'Publish now', approval: true, icon: CheckCircle2 },
    { to: 'active', label: 'Activate', approval: true, icon: Play },
    { to: 'draft', label: 'Back to draft', variant: 'outline', icon: RotateCcw },
    { to: 'archived', label: 'Archive', variant: 'outline', icon: Archive },
  ],
  published: [
    { to: 'active', label: 'Mark active', icon: Play },
    { to: 'completed', label: 'Mark completed', variant: 'outline', icon: CheckCircle2 },
    { to: 'archived', label: 'Archive', variant: 'outline', icon: Archive },
  ],
  active: [
    { to: 'completed', label: 'Close & complete', icon: CheckCircle2 },
    { to: 'archived', label: 'Archive', variant: 'outline', icon: Archive },
  ],
  completed: [
    { to: 'archived', label: 'Archive', variant: 'outline', icon: Archive },
  ],
  archived: [
    { to: 'draft', label: 'Restore to draft', approval: true, variant: 'outline', icon: RotateCcw },
  ],
};

export function StateBar({
  exam,
  busy,
  onTransition,
  onDuplicate,
  onSaveTemplate,
}: {
  exam: ExamDetail;
  busy: boolean;
  onTransition: (state: ExamState) => void;
  onDuplicate: () => void;
  onSaveTemplate: () => void;
}) {
  const [confirmState, setConfirmState] = useState<ExamState | null>(null);
  const meta = STATE_META[exam.examState];
  const actions = NEXT_ACTIONS[exam.examState] ?? [];
  const activeIdx = STATE_ORDER.indexOf(exam.examState);

  return (
    <div className="mb-6 space-y-4 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={meta.variant}>{meta.label}</Badge>
          <span className="text-xs text-muted-foreground">Config v{exam.configVersion}</span>
          {exam.approvedAt && (
            <span className="text-xs text-muted-foreground">
              · Approved {exam.approvedByName ? `by ${exam.approvedByName} ` : ''}on {formatDateTime(exam.approvedAt)}
            </span>
          )}
          {exam.parentExamTitle && (
            <Badge variant="outline">Linked to: {exam.parentExamTitle}</Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={onSaveTemplate}>
            <BookmarkPlus className="mr-2 h-4 w-4" /> Save as Template
          </Button>
          <Button type="button" variant="outline" className="min-h-11" onClick={onDuplicate} disabled={busy}>
            <Copy className="mr-2 h-4 w-4" /> Duplicate
          </Button>
        </div>
      </div>

      {/* Pipeline visualization */}
      <ol className="flex flex-wrap items-center gap-1.5 text-xs" aria-label="Exam lifecycle stages">
        {STATE_ORDER.map((st, idx) => {
          const isCurrent = st === exam.examState;
          const isPast = idx < activeIdx && exam.examState !== 'archived';
          return (
            <li key={st} className="flex items-center gap-1.5">
              <span
                className={
                  isCurrent
                    ? 'rounded-full bg-primary px-2.5 py-1 font-semibold text-primary-foreground'
                    : isPast
                      ? 'rounded-full bg-primary/15 px-2.5 py-1 font-medium text-primary'
                      : 'rounded-full bg-muted px-2.5 py-1 text-muted-foreground'
                }
                aria-current={isCurrent ? 'step' : undefined}
              >
                {STATE_META[st].label}
              </span>
              {idx < STATE_ORDER.length - 1 && <span aria-hidden="true" className="text-muted-foreground">→</span>}
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        {actions.map((act) => {
          const Icon = act.icon;
          const blocked = Boolean(act.approval && !exam.canApprove);
          return (
            <Button
              key={act.to}
              type="button"
              variant={act.variant ?? 'default'}
              className="min-h-11"
              disabled={busy || blocked}
              title={blocked ? 'Requires Exam Controller, Admin, or Owner role' : undefined}
              onClick={() => {
                if (act.to === 'archived' || act.to === 'published' || act.to === 'completed') {
                  setConfirmState(act.to);
                } else {
                  onTransition(act.to);
                }
              }}
            >
              <Icon className="mr-2 h-4 w-4" /> {act.label}
            </Button>
          );
        })}
        {!exam.canApprove && actions.some((a) => a.approval) && (
          <p className="text-xs text-muted-foreground">Approval actions require an Exam Controller, Admin, or Owner.</p>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmState)}
        onOpenChange={(open) => { if (!open) setConfirmState(null); }}
        title={
          confirmState === 'archived' ? `Archive "${exam.title}"?`
            : confirmState === 'completed' ? `Mark "${exam.title}" as completed?`
              : `Publish "${exam.title}"?`
        }
        description={
          confirmState === 'archived'
            ? 'Archived exams are locked for editing and hidden from students. An approver can restore them to draft.'
            : confirmState === 'published'
              ? 'An immutable configuration snapshot will be frozen and eligible students will be notified.'
              : 'This freezes the current exam status as completed.'
        }
        confirmLabel={confirmState === 'archived' ? 'Archive' : confirmState === 'published' ? 'Publish' : 'Complete'}
        variant={confirmState === 'archived' ? 'destructive' : 'default'}
        loading={busy}
        onConfirm={() => {
          if (confirmState) {
            onTransition(confirmState);
            setConfirmState(null);
          }
        }}
      />
    </div>
  );
}
