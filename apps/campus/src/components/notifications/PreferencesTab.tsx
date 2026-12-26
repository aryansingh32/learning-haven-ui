import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Save } from 'lucide-react';
import { toast } from 'sonner';
import { api, put } from '@/api/client';
import { ErrorNote, formatDateTime } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  EVENT_KINDS,
  EVENT_KIND_LABEL,
  notifBase,
  type NotificationEventKind,
  type NotificationPreferences,
} from './types';

function PrefsSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading notification preferences">
      <div className="h-36 animate-pulse rounded-lg border bg-muted/40" />
      <div className="h-52 animate-pulse rounded-lg border bg-muted/40" />
    </div>
  );
}

export function PreferencesTab({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const prefsQuery = useQuery({
    queryKey: ['notif-prefs', orgId],
    queryFn: () => api<NotificationPreferences>(`${notifBase(orgId)}/my/preferences`),
  });

  const [emailEnabled, setEmailEnabled] = useState(true);
  const [inAppEnabled, setInAppEnabled] = useState(true);
  const [muted, setMuted] = useState<NotificationEventKind[]>([]);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!prefsQuery.data) return;
    setEmailEnabled(prefsQuery.data.emailEnabled);
    setInAppEnabled(prefsQuery.data.inAppEnabled);
    setMuted(prefsQuery.data.mutedCategories);
    setDirty(false);
  }, [prefsQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      put<NotificationPreferences>(`${notifBase(orgId)}/my/preferences`, {
        emailEnabled,
        inAppEnabled,
        mutedCategories: muted,
      }),
    onSuccess: (updated) => {
      qc.setQueryData(['notif-prefs', orgId], updated);
      setDirty(false);
      toast.success('Notification preferences saved.');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not save preferences.'),
  });

  const toggleCategory = (kind: NotificationEventKind, mute: boolean) => {
    setDirty(true);
    setMuted((prev) => (mute ? [...new Set([...prev, kind])] : prev.filter((k) => k !== kind)));
  };

  if (prefsQuery.isLoading) return <PrefsSkeleton />;
  if (prefsQuery.error) return <ErrorNote error={prefsQuery.error} onRetry={() => void prefsQuery.refetch()} />;

  const emailConfigured = prefsQuery.data?.emailConfigured ?? false;

  return (
    <div className="min-w-0 space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Delivery Channels</CardTitle>
          <CardDescription>
            Preferences apply only to this college workspace.
            {prefsQuery.data?.updatedAt ? ` Last updated ${formatDateTime(prefsQuery.data.updatedAt)}.` : ''}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start justify-between gap-4 rounded-md border p-3.5">
            <div className="space-y-0.5">
              <Label htmlFor="pref-inapp" className="text-sm font-medium">
                In-app notifications
              </Label>
              <p className="text-xs text-muted-foreground">
                Show announcements, exam alerts, and results inside your Campus inbox.
              </p>
            </div>
            <Switch
              id="pref-inapp"
              checked={inAppEnabled}
              onCheckedChange={(v) => {
                setInAppEnabled(v);
                setDirty(true);
              }}
              aria-label="Enable in-app notifications"
            />
          </div>

          <div className="space-y-2 rounded-md border p-3.5">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-0.5">
                <Label htmlFor="pref-email" className="text-sm font-medium">
                  Email notifications (Resend)
                </Label>
                <p className="text-xs text-muted-foreground">
                  Receive email copies of reminders, schedule changes, and result publications.
                </p>
              </div>
              <Switch
                id="pref-email"
                checked={emailEnabled}
                onCheckedChange={(v) => {
                  setEmailEnabled(v);
                  setDirty(true);
                }}
                aria-label="Enable email notifications"
              />
            </div>
            {!emailConfigured && (
              <p className="flex items-start gap-1.5 text-xs text-warning" role="note">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>
                  This server is running in <strong>in-app only</strong> mode because Resend email is not configured yet.
                  Your choice is saved for when email delivery is enabled.
                </span>
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Muted Categories</CardTitle>
          <CardDescription>
            Check any category you want to silence across both in-app and email notifications.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {EVENT_KINDS.map((kind) => {
              const isMuted = muted.includes(kind);
              const id = `pref-mute-${kind}`;
              return (
                <div key={kind} className="flex items-center gap-2.5 rounded-md border px-3 py-2.5">
                  <Checkbox
                    id={id}
                    checked={isMuted}
                    onCheckedChange={(v) => toggleCategory(kind, v === true)}
                  />
                  <Label htmlFor={id} className="cursor-pointer text-sm font-normal">
                    {EVENT_KIND_LABEL[kind]}
                  </Label>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p className="text-xs text-muted-foreground">
              {muted.length === 0 ? 'All categories active.' : `${muted.length} categor${muted.length === 1 ? 'y' : 'ies'} muted.`}
            </p>
            <Button
              type="button"
              className="min-h-11"
              disabled={!dirty || saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              <Save className="mr-1.5 h-4 w-4" aria-hidden />
              {saveMutation.isPending ? 'Saving…' : 'Save preferences'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
