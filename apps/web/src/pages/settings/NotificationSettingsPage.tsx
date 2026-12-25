import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bell, Mail } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/shared';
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
  const prefs = useQuery({ queryKey: ['notification-prefs'], queryFn: fetchNotificationPreferences, retry: false });
  const save = useMutation({
    mutationFn: saveNotificationPreferences,
    onSuccess: (p) => { qc.setQueryData(['notification-prefs'], p); toast.success('Saved'); },
    onError: () => toast.error('Could not save. Try again.'),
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
        <button type="button" onClick={() => void prefs.refetch()} className="min-h-11 rounded-full border border-border px-5 text-sm font-semibold text-foreground hover:bg-secondary">Retry</button>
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

      <section className="space-y-3">
        <h2 className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground flex items-center gap-2 border-b border-border pb-3">
          <Mail className="h-5 w-5 text-muted-foreground" aria-hidden="true" /> Email
        </h2>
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
      </section>

      {GROUPS.map((group) => (
        <section key={group.title} className="space-y-3">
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
        </section>
      ))}
    </div>
  );
}
