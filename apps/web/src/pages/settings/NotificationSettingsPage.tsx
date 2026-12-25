import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { toast } from 'sonner';
import { AlertCircle, Bell, Check, Loader2, Mail } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/shared';
import { MOTION_DURATION, MOTION_EASE, SCALE_IN_PROPS } from '@/lib/motion';
import { fetchNotificationPreferences, saveNotificationPreferences, type NotificationKind, type NotificationPreferences } from '@/services/campus.service';

const GROUPS: Array<{ title: string; items: Array<{ kind: NotificationKind; label: string; hint: string }> }> = [
  {
    title: 'Learning and college tests',
    items: [
      { kind: 'test_assigned', label: 'New tests', hint: 'When your college gives you a test.' },
      { kind: 'test_closing', label: 'Test closing soon', hint: "A day before a test you haven't submitted closes." },
      { kind: 'result_released', label: 'Results', hint: 'When your score is out.' },
      { kind: 'feedback', label: 'Feedback', hint: 'When an evaluator marks your written answers.' },
      { kind: 'course_assigned', label: 'New courses', hint: 'When your college gives you a course.' },
      { kind: 'course_due', label: 'Course due soon', hint: 'Two days before a course is due.' },
    ],
  },
  {
    title: 'Career and jobs',
    items: [
      { kind: 'drive_announced', label: 'Placement drives', hint: "When a company you're eligible for opens applications." },
      { kind: 'drive_update', label: 'Drive updates', hint: 'Shortlists, selections, and the last day to apply.' },
      { kind: 'job_alert', label: 'Job alerts', hint: 'New jobs on Forge that match you.' },
    ],
  },
  {
    title: 'Community and updates',
    items: [
      { kind: 'announcement', label: 'Announcements', hint: 'Messages from your college or Forge.' },
      { kind: 'community_reply', label: 'Replies to your doubts', hint: 'When someone in your college answers a thread you started.' },
      { kind: 'team_request', label: 'Team requests', hint: 'When someone asks to join a team you lead.' },
      { kind: 'team_update', label: 'Team updates', hint: "When you're accepted onto a team, or removed." },
    ],
  },
];

export default function NotificationSettingsPage({ embedded = false }: { embedded?: boolean }) {
  const qc = useQueryClient();
  const reduce = useReducedMotion();
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const prefs = useQuery({ queryKey: ['notification-prefs'], queryFn: fetchNotificationPreferences, retry: false });
  const save = useMutation({
    mutationFn: saveNotificationPreferences,
    onMutate: () => setSaveState('saving'),
    onSuccess: (p) => {
      qc.setQueryData(['notification-prefs'], p);
      setSaveState('saved');
      toast.success('Saved');
      setTimeout(() => setSaveState('idle'), 2000);
    },
    onError: () => {
      setSaveState('error');
      toast.error('Could not save. Try again.');
      setTimeout(() => setSaveState('idle'), 2500);
    },
  });

  if (prefs.isLoading) {
    return (
      <div className={embedded ? 'max-w-3xl space-y-6' : 'mx-auto max-w-3xl space-y-6 pb-20 md:pb-10'} aria-busy="true">
        <Skeleton className="h-16 w-64 rounded-lg" />
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }
  if (prefs.isError) {
    return (
      <div role="alert" className="mx-auto max-w-2xl py-16 border-y border-border flex items-center justify-between gap-4">
        <p className="text-base text-foreground">Notification settings are unavailable right now.</p>
        <button type="button" onClick={() => void prefs.refetch()} className="forge-press min-h-11 rounded-full border border-border px-5 text-sm font-semibold text-foreground hover:bg-secondary">Retry</button>
      </div>
    );
  }
  const p = prefs.data as NotificationPreferences;
  const toggleKind = (k: NotificationKind, on: boolean) =>
    save.mutate({ mutedKinds: on ? p.mutedKinds.filter((x) => x !== k) : [...p.mutedKinds, k] });

  return (
    <div className={embedded ? 'max-w-3xl space-y-8' : 'mx-auto max-w-3xl space-y-8 pb-20 md:pb-10'}>
      {!embedded && (
        <PageHeader
          tone="career"
          icon={<Bell className="h-5 w-5 text-primary" aria-hidden="true" />}
          title="Notifications"
          description="Choose what you hear about. Anything turned off here stops appearing in the bell and by email."
        />
      )}

      <motion.section
        initial={reduce ? false : { opacity: 0, y: 5 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
        className="space-y-3"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
          <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground flex items-center gap-2">
            <Mail className="h-5 w-5 text-muted-foreground" aria-hidden="true" /> Email
          </h2>
          <AnimatePresence mode="wait" initial={false}>
            {saveState !== 'idle' && (
              <motion.span
                key={saveState}
                role="status"
                initial={reduce ? false : SCALE_IN_PROPS.initial}
                animate={{ opacity: 1, scale: 1 }}
                exit={reduce ? undefined : SCALE_IN_PROPS.exit}
                transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                className={
                  saveState === 'saving'
                    ? 'inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-[13px] font-semibold text-muted-foreground'
                    : saveState === 'saved'
                      ? 'inline-flex items-center gap-1.5 rounded-full bg-success/15 px-3 py-1 text-[13px] font-semibold text-success-text'
                      : 'inline-flex items-center gap-1.5 rounded-full bg-error/15 px-3 py-1 text-[13px] font-semibold text-error'
                }
              >
                {saveState === 'saving' && <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                {saveState === 'saved' && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                {saveState === 'error' && <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : 'Save failed'}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <div className="divide-y divide-border">
          <label className="flex min-h-14 items-center justify-between gap-4 py-3 cursor-pointer">
            <span>
              <span className="block text-base font-semibold text-foreground">Send me emails</span>
              <span className="block text-sm text-muted-foreground">To the address you sign in with.</span>
            </span>
            <Switch checked={p.emailEnabled} onCheckedChange={(v) => save.mutate({ emailEnabled: v })} aria-label="Send me emails" />
          </label>
          <label className="flex min-h-14 items-center justify-between gap-4 py-3 cursor-pointer">
            <span>
              <span className="block text-base font-semibold text-foreground">One daily summary instead</span>
              <span className="block text-sm text-muted-foreground">A single email a day with everything new.</span>
            </span>
            <Switch checked={p.dailyDigest} disabled={!p.emailEnabled} onCheckedChange={(v) => save.mutate({ dailyDigest: v })} aria-label="Daily summary" />
          </label>
        </div>
      </motion.section>

      {GROUPS.map((group, idx) => (
        <motion.section
          key={group.title}
          initial={reduce ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduce ? 0 : MOTION_DURATION.ui,
            ease: MOTION_EASE.out,
            delay: reduce ? 0 : Math.min(idx + 1, 3) * 0.025,
          }}
          className="space-y-3"
        >
          <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground border-b border-border pb-3">
            {group.title}
          </h2>
          <ul className="divide-y divide-border">
            {group.items.map((k) => (
              <li key={k.kind}>
                <label className="flex min-h-14 items-center justify-between gap-4 py-3 cursor-pointer">
                  <span>
                    <span className="block text-base font-semibold text-foreground">{k.label}</span>
                    <span className="block text-sm text-muted-foreground">{k.hint}</span>
                  </span>
                  <Switch checked={!p.mutedKinds.includes(k.kind)} onCheckedChange={(v) => toggleKind(k.kind, v)} aria-label={k.label} />
                </label>
              </li>
            ))}
          </ul>
        </motion.section>
      ))}
    </div>
  );
}
