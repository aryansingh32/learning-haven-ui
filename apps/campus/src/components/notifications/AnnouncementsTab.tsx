import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Pencil, Pin, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, del, patch, post } from '@/api/client';
import { EmptyState, ErrorNote, formatDateTime, toLocalInput } from '@/components/common';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  AUDIENCE_LABEL,
  AUDIENCE_TYPES,
  notifBase,
  type AnnouncementItem,
  type AudienceOptions,
  type AudienceType,
} from './types';

function AnnouncementsSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading announcements">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-28 animate-pulse rounded-lg border bg-muted/40" />
      ))}
    </div>
  );
}

interface FormState {
  title: string;
  body: string;
  audienceType: AudienceType;
  audienceId: string;
  pinned: boolean;
  publishNow: boolean;
  publishedAtLocal: string;
  expiresAtLocal: string;
  notifyAudience: boolean;
}

const emptyForm = (): FormState => ({
  title: '',
  body: '',
  audienceType: 'all',
  audienceId: '',
  pinned: false,
  publishNow: true,
  publishedAtLocal: '',
  expiresAtLocal: '',
  notifyAudience: true,
});

export function AnnouncementsTab({
  orgId,
  canManage,
  emailConfigured,
}: {
  orgId: string;
  canManage: boolean;
  emailConfigured: boolean;
}) {
  const qc = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<AnnouncementItem | null>(null);
  const [deleting, setDeleting] = useState<AnnouncementItem | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});

  const listQuery = useQuery({
    queryKey: ['notif-announcements', orgId, canManage],
    queryFn: () =>
      api<{ items: AnnouncementItem[] }>(
        canManage ? `${notifBase(orgId)}/announcements` : `${notifBase(orgId)}/my/announcements`
      ),
  });

  const audiencesQuery = useQuery({
    queryKey: ['notif-audiences', orgId],
    queryFn: () => api<AudienceOptions>(`${notifBase(orgId)}/audiences`),
    enabled: canManage && dialogOpen,
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const nextErrors: Partial<Record<keyof FormState, string>> = {};
      if (!form.title.trim()) nextErrors.title = 'Enter a title for this announcement.';
      if (!form.body.trim()) nextErrors.body = 'Enter the announcement message.';
      if ((form.audienceType === 'batch' || form.audienceType === 'department') && !form.audienceId) {
        nextErrors.audienceId = `Select a target ${form.audienceType}.`;
      }
      const publishedIso = form.publishNow
        ? new Date().toISOString()
        : form.publishedAtLocal
          ? new Date(form.publishedAtLocal).toISOString()
          : null;
      const expiresIso = form.expiresAtLocal ? new Date(form.expiresAtLocal).toISOString() : null;
      if (publishedIso && expiresIso && new Date(expiresIso) <= new Date(publishedIso)) {
        nextErrors.expiresAtLocal = 'Expiry time must be after the publish time.';
      }
      setErrors(nextErrors);
      if (Object.keys(nextErrors).length > 0) {
        throw new Error('VALIDATION');
      }

      const payload = {
        title: form.title.trim(),
        body: form.body.trim(),
        audienceType: form.audienceType,
        audienceId: form.audienceType === 'batch' || form.audienceType === 'department' ? form.audienceId : null,
        pinned: form.pinned,
        publishedAt: publishedIso,
        expiresAt: expiresIso,
      };

      if (editing) {
        return patch<{ announcement: AnnouncementItem; fanout?: null }>(
          `${notifBase(orgId)}/announcements/${editing.id}`,
          payload
        );
      }
      return post<{ announcement: AnnouncementItem; fanout?: { inAppSent: number; inAppScheduled: number } | null }>(
        `${notifBase(orgId)}/announcements`,
        {
          ...payload,
          publishNow: form.publishNow,
          notifyAudience: form.notifyAudience && Boolean(publishedIso),
          channels: emailConfigured ? ['in_app', 'email'] : ['in_app'],
        }
      );
    },
    onSuccess: (res) => {
      const fanout = res.fanout ?? null;
      if (fanout && (fanout.inAppSent > 0 || fanout.inAppScheduled > 0)) {
        toast.success(
          `Announcement saved (${fanout.inAppSent} sent in-app, ${fanout.inAppScheduled} scheduled).`
        );
      } else {
        toast.success(editing ? 'Announcement updated.' : 'Announcement saved.');
      }
      setDialogOpen(false);
      setEditing(null);
      setErrors({});
      void qc.invalidateQueries({ queryKey: ['notif-announcements', orgId] });
      void qc.invalidateQueries({ queryKey: ['notif-history', orgId] });
      void qc.invalidateQueries({ queryKey: ['notif-inbox', orgId] });
    },
    onError: (err) => {
      if (err instanceof Error && err.message === 'VALIDATION') return;
      toast.error(err instanceof Error ? err.message : 'Could not save announcement.');
    },
  });

  const togglePin = useMutation({
    mutationFn: (a: AnnouncementItem) =>
      patch(`${notifBase(orgId)}/announcements/${a.id}`, { pinned: !a.pinned }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['notif-announcements', orgId] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not update pin state.'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => del(`${notifBase(orgId)}/announcements/${id}`),
    onSuccess: () => {
      toast.success('Announcement deleted.');
      setDeleting(null);
      void qc.invalidateQueries({ queryKey: ['notif-announcements', orgId] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not delete announcement.'),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setErrors({});
    setDialogOpen(true);
  };

  const openEdit = (a: AnnouncementItem) => {
    setEditing(a);
    setForm({
      title: a.title,
      body: a.body,
      audienceType: a.audienceType,
      audienceId: a.audienceId ?? '',
      pinned: a.pinned,
      publishNow: false,
      publishedAtLocal: a.publishedAt ? toLocalInput(new Date(a.publishedAt)) : '',
      expiresAtLocal: a.expiresAt ? toLocalInput(new Date(a.expiresAt)) : '',
      notifyAudience: false,
    });
    setErrors({});
    setDialogOpen(true);
  };

  const items = listQuery.data?.items ?? [];
  const batches = audiencesQuery.data?.batches ?? [];
  const departments = audiencesQuery.data?.departments ?? [];

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Megaphone className="h-4 w-4 text-muted-foreground" aria-hidden />
          <span>{canManage ? 'College Announcements' : 'Published Announcements'}</span>
          <Badge variant="secondary">{items.length}</Badge>
        </div>
        {canManage && (
          <Button type="button" className="min-h-11" onClick={openCreate}>
            <Plus className="mr-1.5 h-4 w-4" aria-hidden />
            New announcement
          </Button>
        )}
      </div>

      {listQuery.isLoading ? (
        <AnnouncementsSkeleton />
      ) : listQuery.error ? (
        <ErrorNote error={listQuery.error} onRetry={() => void listQuery.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No announcements yet"
          action={
            canManage ? (
              <Button type="button" className="min-h-11" onClick={openCreate}>
                Post first announcement
              </Button>
            ) : undefined
          }
        >
          {canManage
            ? 'Share notices with everyone, students, staff, or a specific batch or department.'
            : 'Published notices relevant to your role, batch, or department will show up here.'}
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {items.map((a) => {
            const isDraft = !a.publishedAt;
            const isScheduled = Boolean(a.publishedAt && new Date(a.publishedAt).getTime() > Date.now());
            const isExpired = Boolean(a.expiresAt && new Date(a.expiresAt).getTime() <= Date.now());
            return (
              <Card key={a.id} className={a.pinned ? 'border-primary/40' : undefined}>
                <CardContent className="space-y-2.5 p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {a.pinned && (
                          <Badge variant="default" className="gap-1">
                            <Pin className="h-3 w-3" aria-hidden />
                            Pinned
                          </Badge>
                        )}
                        <h3 className="text-sm font-semibold">{a.title}</h3>
                        <Badge variant="outline">
                          {AUDIENCE_LABEL[a.audienceType]}
                          {a.audienceName ? `: ${a.audienceName}` : ''}
                        </Badge>
                        {isDraft && <Badge variant="secondary">Draft</Badge>}
                        {isScheduled && <Badge variant="outline">Scheduled</Badge>}
                        {isExpired && <Badge variant="warning">Expired</Badge>}
                      </div>
                      <p className="whitespace-pre-line text-sm text-muted-foreground">{a.body}</p>
                      <p className="text-xs text-muted-foreground">
                        {a.publishedAt ? `Published ${formatDateTime(a.publishedAt)}` : `Created ${formatDateTime(a.createdAt)}`}
                        {a.expiresAt ? ` · Expires ${formatDateTime(a.expiresAt)}` : ''}
                        {a.createdByName ? ` · By ${a.createdByName}` : ''}
                      </p>
                    </div>

                    {canManage && (
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          className="min-h-11"
                          onClick={() => togglePin.mutate(a)}
                          aria-label={a.pinned ? `Unpin "${a.title}"` : `Pin "${a.title}"`}
                        >
                          <Pin className="h-4 w-4" aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          onClick={() => openEdit(a)}
                          aria-label={`Edit "${a.title}"`}
                        >
                          <Pencil className="mr-1 h-4 w-4" aria-hidden />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          className="min-h-11 text-destructive hover:text-destructive"
                          onClick={() => setDeleting(a)}
                          aria-label={`Delete "${a.title}"`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </Button>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit announcement' : 'New announcement'}</DialogTitle>
            <DialogDescription>
              Target the right college audience and optionally pin or schedule expiry.
            </DialogDescription>
          </DialogHeader>

          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="ann-title">Title</Label>
              <Input
                id="ann-title"
                className="min-h-11"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                aria-invalid={Boolean(errors.title)}
                aria-describedby={errors.title ? 'ann-title-err' : undefined}
                placeholder="e.g. Midterm Seating Chart Posted"
                maxLength={200}
              />
              {errors.title && (
                <p id="ann-title-err" className="text-xs text-destructive" role="alert">
                  {errors.title}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ann-body">Message</Label>
              <Textarea
                id="ann-body"
                rows={4}
                value={form.body}
                onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
                aria-invalid={Boolean(errors.body)}
                aria-describedby={errors.body ? 'ann-body-err' : undefined}
                placeholder="Write clear instructions for recipients…"
                maxLength={10000}
              />
              {errors.body && (
                <p id="ann-body-err" className="text-xs text-destructive" role="alert">
                  {errors.body}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ann-audience-type">Audience</Label>
                <select
                  id="ann-audience-type"
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                  value={form.audienceType}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      audienceType: e.target.value as AudienceType,
                      audienceId: '',
                    }))
                  }
                >
                  {AUDIENCE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {AUDIENCE_LABEL[t]}
                    </option>
                  ))}
                </select>
              </div>

              {(form.audienceType === 'batch' || form.audienceType === 'department') && (
                <div className="space-y-1.5">
                  <Label htmlFor="ann-audience-id">
                    {form.audienceType === 'batch' ? 'Batch' : 'Department'}
                  </Label>
                  <select
                    id="ann-audience-id"
                    className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                    value={form.audienceId}
                    onChange={(e) => setForm((f) => ({ ...f, audienceId: e.target.value }))}
                    aria-invalid={Boolean(errors.audienceId)}
                    aria-describedby={errors.audienceId ? 'ann-audience-id-err' : undefined}
                  >
                    <option value="">Select {form.audienceType}…</option>
                    {form.audienceType === 'batch'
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
                    <p id="ann-audience-id-err" className="text-xs text-destructive" role="alert">
                      {errors.audienceId}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-5">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="ann-pinned"
                  checked={form.pinned}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, pinned: v === true }))}
                />
                <Label htmlFor="ann-pinned" className="cursor-pointer font-normal">
                  Pin to top
                </Label>
              </div>

              {!editing && (
                <>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="ann-publish-now"
                      checked={form.publishNow}
                      onCheckedChange={(v) => setForm((f) => ({ ...f, publishNow: v === true }))}
                    />
                    <Label htmlFor="ann-publish-now" className="cursor-pointer font-normal">
                      Publish immediately
                    </Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="ann-notify"
                      checked={form.notifyAudience}
                      onCheckedChange={(v) => setForm((f) => ({ ...f, notifyAudience: v === true }))}
                    />
                    <Label htmlFor="ann-notify" className="cursor-pointer font-normal">
                      Send notification fanout
                    </Label>
                  </div>
                </>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(!form.publishNow || editing) && (
                <div className="space-y-1.5">
                  <Label htmlFor="ann-published-at">Publish at (optional)</Label>
                  <Input
                    id="ann-published-at"
                    type="datetime-local"
                    className="min-h-11"
                    value={form.publishedAtLocal}
                    onChange={(e) => setForm((f) => ({ ...f, publishedAtLocal: e.target.value }))}
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="ann-expires-at">Expires at (optional)</Label>
                <Input
                  id="ann-expires-at"
                  type="datetime-local"
                  className="min-h-11"
                  value={form.expiresAtLocal}
                  onChange={(e) => setForm((f) => ({ ...f, expiresAtLocal: e.target.value }))}
                  aria-invalid={Boolean(errors.expiresAtLocal)}
                  aria-describedby={errors.expiresAtLocal ? 'ann-expires-err' : undefined}
                />
                {errors.expiresAtLocal && (
                  <p id="ann-expires-err" className="text-xs text-destructive" role="alert">
                    {errors.expiresAtLocal}
                  </p>
                )}
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="min-h-11" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Saving…' : editing ? 'Save changes' : 'Create announcement'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(v) => {
          if (!v) setDeleting(null);
        }}
        title="Delete announcement?"
        description={
          deleting ? `“${deleting.title}” will be removed permanently for all recipients.` : undefined
        }
        confirmLabel="Delete"
        variant="destructive"
        loading={deleteMutation.isPending}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
      />
    </div>
  );
}
