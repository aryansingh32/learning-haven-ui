import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Play, Send } from 'lucide-react';
import { toast } from 'sonner';
import { api, post } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  AUDIENCE_LABEL,
  AUDIENCE_TYPES,
  EVENT_KINDS,
  EVENT_KIND_LABEL,
  notifBase,
  type AudienceOptions,
  type AudienceType,
  type BroadcastResult,
  type DispatchResult,
  type NotificationChannel,
  type NotificationEventKind,
} from './types';

export function BroadcastTab({
  orgId,
  emailConfigured,
}: {
  orgId: string;
  emailConfigured: boolean;
}) {
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [eventKind, setEventKind] = useState<NotificationEventKind>('bulk_broadcast');
  const [audienceType, setAudienceType] = useState<AudienceType>('all');
  const [audienceId, setAudienceId] = useState('');
  const [inApp, setInApp] = useState(true);
  const [email, setEmail] = useState(emailConfigured);
  const [scheduledForLocal, setScheduledForLocal] = useState('');
  const [link, setLink] = useState('');
  const [createAnnouncement, setCreateAnnouncement] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [lastResult, setLastResult] = useState<BroadcastResult | null>(null);

  const audiencesQuery = useQuery({
    queryKey: ['notif-audiences', orgId],
    queryFn: () => api<AudienceOptions>(`${notifBase(orgId)}/audiences`),
  });

  const sendMutation = useMutation({
    mutationFn: async () => {
      const nextErrors: Record<string, string> = {};
      if (!title.trim()) nextErrors.title = 'Enter a subject / title.';
      if (!body.trim()) nextErrors.body = 'Enter the message body.';
      if ((audienceType === 'batch' || audienceType === 'department') && !audienceId) {
        nextErrors.audienceId = `Select a target ${audienceType}.`;
      }
      const channels: NotificationChannel[] = [];
      if (inApp) channels.push('in_app');
      if (email) channels.push('email');
      if (channels.length === 0) nextErrors.channels = 'Choose at least one delivery channel.';
      if (link.trim() && (!link.trim().startsWith('/') || link.trim().startsWith('//'))) {
        nextErrors.link = 'Use a relative path starting with / (for example /college/drives).';
      }
      setErrors(nextErrors);
      if (Object.keys(nextErrors).length > 0) throw new Error('VALIDATION');

      return post<BroadcastResult>(`${notifBase(orgId)}/broadcast`, {
        title: title.trim(),
        body: body.trim(),
        eventKind,
        audienceType,
        audienceId: audienceType === 'batch' || audienceType === 'department' ? audienceId : null,
        channels,
        scheduledFor: scheduledForLocal ? new Date(scheduledForLocal).toISOString() : null,
        link: link.trim() || null,
        createAnnouncement,
        pinned,
      });
    },
    onSuccess: (res) => {
      setLastResult(res);
      toast.success(`Processed ${res.totalRecipients} recipient${res.totalRecipients === 1 ? '' : 's'}.`);
      setTitle('');
      setBody('');
      setLink('');
      setScheduledForLocal('');
      void qc.invalidateQueries({ queryKey: ['notif-history', orgId] });
      void qc.invalidateQueries({ queryKey: ['notif-announcements', orgId] });
      void qc.invalidateQueries({ queryKey: ['notif-inbox', orgId] });
    },
    onError: (err) => {
      if (err instanceof Error && err.message === 'VALIDATION') return;
      toast.error(err instanceof Error ? err.message : 'Broadcast failed.');
    },
  });

  const dispatchMutation = useMutation({
    mutationFn: () => post<DispatchResult>(`${notifBase(orgId)}/dispatch-due`, { limit: 100 }),
    onSuccess: (res) => {
      toast.success(
        `Claimed ${res.claimed}: ${res.inAppSent} in-app sent, ${res.emailSent} emailed, ${res.skippedUnconfigured} skipped (unconfigured), ${res.retried} retried, ${res.failed} failed.`
      );
      void qc.invalidateQueries({ queryKey: ['notif-history', orgId] });
      void qc.invalidateQueries({ queryKey: ['notif-inbox', orgId] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Dispatch failed.'),
  });

  const batches = audiencesQuery.data?.batches ?? [];
  const departments = audiencesQuery.data?.departments ?? [];

  return (
    <div className="min-w-0 space-y-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="text-base">Send or Schedule Broadcast</CardTitle>
            <CardDescription>
              Fans out real notification jobs and in-app inbox rows while honoring each user’s preferences.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 shrink-0"
            disabled={dispatchMutation.isPending}
            onClick={() => dispatchMutation.mutate()}
          >
            <Play className="mr-1.5 h-4 w-4" aria-hidden />
            {dispatchMutation.isPending ? 'Dispatching…' : 'Dispatch due queue'}
          </Button>
        </CardHeader>

        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              sendMutation.mutate();
            }}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="bcast-event-kind">Category</Label>
                <select
                  id="bcast-event-kind"
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                  value={eventKind}
                  onChange={(e) => setEventKind(e.target.value as NotificationEventKind)}
                >
                  {EVENT_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {EVENT_KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bcast-audience-type">Audience</Label>
                <select
                  id="bcast-audience-type"
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                  value={audienceType}
                  onChange={(e) => {
                    setAudienceType(e.target.value as AudienceType);
                    setAudienceId('');
                  }}
                >
                  {AUDIENCE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {AUDIENCE_LABEL[t]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {(audienceType === 'batch' || audienceType === 'department') && (
              <div className="space-y-1.5">
                <Label htmlFor="bcast-audience-id">
                  Target {audienceType === 'batch' ? 'batch' : 'department'}
                </Label>
                <select
                  id="bcast-audience-id"
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                  value={audienceId}
                  onChange={(e) => setAudienceId(e.target.value)}
                  aria-invalid={Boolean(errors.audienceId)}
                  aria-describedby={errors.audienceId ? 'bcast-audience-id-err' : undefined}
                >
                  <option value="">Select {audienceType}…</option>
                  {audienceType === 'batch'
                    ? batches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))
                    : departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                </select>
                {errors.audienceId && (
                  <p id="bcast-audience-id-err" className="text-xs text-destructive" role="alert">
                    {errors.audienceId}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="bcast-title">Subject / Title</Label>
              <Input
                id="bcast-title"
                className="min-h-11"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                aria-invalid={Boolean(errors.title)}
                aria-describedby={errors.title ? 'bcast-title-err' : undefined}
                placeholder="e.g. Tomorrow's Exam Starts at 10:00 AM"
                maxLength={200}
              />
              {errors.title && (
                <p id="bcast-title-err" className="text-xs text-destructive" role="alert">
                  {errors.title}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bcast-body">Message</Label>
              <Textarea
                id="bcast-body"
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                aria-invalid={Boolean(errors.body)}
                aria-describedby={errors.body ? 'bcast-body-err' : undefined}
                placeholder="Write concise details for recipients…"
                maxLength={10000}
              />
              {errors.body && (
                <p id="bcast-body-err" className="text-xs text-destructive" role="alert">
                  {errors.body}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="bcast-schedule">Schedule for (optional)</Label>
                <Input
                  id="bcast-schedule"
                  type="datetime-local"
                  className="min-h-11"
                  value={scheduledForLocal}
                  onChange={(e) => setScheduledForLocal(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">Leave blank to send immediately.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bcast-link">Internal link (optional)</Label>
                <Input
                  id="bcast-link"
                  className="min-h-11"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  aria-invalid={Boolean(errors.link)}
                  aria-describedby={errors.link ? 'bcast-link-err' : undefined}
                  placeholder="/college"
                />
                {errors.link && (
                  <p id="bcast-link-err" className="text-xs text-destructive" role="alert">
                    {errors.link}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-2 rounded-md border bg-muted/30 p-3">
              <p className="text-sm font-medium">Delivery channels</p>
              <div className="flex flex-wrap gap-5">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="bcast-ch-inapp"
                    checked={inApp}
                    onCheckedChange={(v) => setInApp(v === true)}
                  />
                  <Label htmlFor="bcast-ch-inapp" className="cursor-pointer font-normal">
                    In-app inbox
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="bcast-ch-email"
                    checked={email}
                    onCheckedChange={(v) => setEmail(v === true)}
                  />
                  <Label htmlFor="bcast-ch-email" className="cursor-pointer font-normal">
                    Email (Resend)
                  </Label>
                </div>
              </div>
              {email && !emailConfigured && (
                <p className="flex items-start gap-1.5 text-xs text-warning" role="note">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span>
                    RESEND_API_KEY is not configured. Immediate email jobs will be honestly recorded as{' '}
                    <strong>skipped_unconfigured</strong> (no email send is faked).
                  </span>
                </p>
              )}
              {errors.channels && (
                <p className="text-xs text-destructive" role="alert">
                  {errors.channels}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-5">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="bcast-create-ann"
                  checked={createAnnouncement}
                  onCheckedChange={(v) => setCreateAnnouncement(v === true)}
                />
                <Label htmlFor="bcast-create-ann" className="cursor-pointer font-normal">
                  Also publish as an announcement
                </Label>
              </div>
              {createAnnouncement && (
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="bcast-pinned"
                    checked={pinned}
                    onCheckedChange={(v) => setPinned(v === true)}
                  />
                  <Label htmlFor="bcast-pinned" className="cursor-pointer font-normal">
                    Pin announcement
                  </Label>
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <Button type="submit" className="min-h-11" disabled={sendMutation.isPending}>
                <Send className="mr-1.5 h-4 w-4" aria-hidden />
                {sendMutation.isPending
                  ? 'Sending…'
                  : scheduledForLocal
                    ? 'Schedule broadcast'
                    : 'Send broadcast'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {lastResult && (
        <Card className="border-primary/40">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden />
              Last broadcast summary
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2 text-xs">
            <Badge variant="secondary">{lastResult.totalRecipients} audience</Badge>
            <Badge variant="success">{lastResult.inAppSent} in-app sent</Badge>
            {lastResult.inAppScheduled > 0 && <Badge variant="outline">{lastResult.inAppScheduled} in-app scheduled</Badge>}
            {lastResult.emailQueued > 0 && <Badge variant="default">{lastResult.emailQueued} email queued</Badge>}
            {lastResult.emailScheduled > 0 && <Badge variant="outline">{lastResult.emailScheduled} email scheduled</Badge>}
            {lastResult.skippedPreference > 0 && <Badge variant="secondary">{lastResult.skippedPreference} skipped (prefs)</Badge>}
            {lastResult.skippedUnconfigured > 0 && <Badge variant="warning">{lastResult.skippedUnconfigured} skipped (email unset)</Badge>}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
