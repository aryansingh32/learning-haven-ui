export const AUDIENCE_TYPES = ['all', 'students', 'staff', 'batch', 'department'] as const;
export type AudienceType = (typeof AUDIENCE_TYPES)[number];

export const NOTIFICATION_CHANNELS = ['in_app', 'email'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const EVENT_KINDS = [
  'announcement',
  'exam_reminder',
  'faculty_reminder',
  'schedule_change',
  'admit_card',
  'exam_start',
  'submission_receipt',
  'result_published',
  'reeval_deadline',
  'drive_announcement',
  'bulk_broadcast',
] as const;
export type NotificationEventKind = (typeof EVENT_KINDS)[number];

export const JOB_STATUSES = [
  'scheduled',
  'queued',
  'sending',
  'sent',
  'failed',
  'skipped_unconfigured',
  'skipped_preference',
] as const;
export type NotificationJobStatus = (typeof JOB_STATUSES)[number];

export interface NotificationsConfig {
  emailConfigured: boolean;
  emailProvider: 'resend' | 'unconfigured';
  mode: 'email_and_in_app' | 'in_app_only';
  fromEmail: string | null;
}

export interface AudienceOptions {
  batches: Array<{ id: string; name: string; status: string }>;
  departments: Array<{ id: string; name: string; code: string }>;
}

export interface InboxItem {
  id: string;
  orgId: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  emailedAt: string | null;
  createdAt: string;
}

export interface InboxResponse {
  unread: number;
  total: number;
  limit: number;
  offset: number;
  items: InboxItem[];
}

export interface AnnouncementItem {
  id: string;
  orgId: string;
  title: string;
  body: string;
  audienceType: AudienceType;
  audienceId: string | null;
  audienceName: string | null;
  pinned: boolean;
  publishedAt: string | null;
  expiresAt: string | null;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationJobItem {
  id: string;
  orgId: string;
  channel: NotificationChannel;
  eventKind: NotificationEventKind;
  recipientUserId: string | null;
  recipientName: string | null;
  recipientEmail: string | null;
  subject: string;
  body: string;
  scheduledFor: string;
  status: NotificationJobStatus;
  attempts: number;
  maxAttempts: number;
  nextRunAt: string;
  lastError: string | null;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
  sentAt: string | null;
}

export interface HistoryResponse {
  emailConfigured: boolean;
  total: number;
  limit: number;
  offset: number;
  countsByStatus: Record<NotificationJobStatus, number>;
  items: NotificationJobItem[];
}

export interface NotificationPreferences {
  orgId: string;
  userId: string;
  emailEnabled: boolean;
  inAppEnabled: boolean;
  mutedCategories: NotificationEventKind[];
  updatedAt: string | null;
  emailConfigured: boolean;
}

export interface BroadcastResult {
  announcementId: string | null;
  totalRecipients: number;
  inAppSent: number;
  inAppScheduled: number;
  emailQueued: number;
  emailScheduled: number;
  skippedPreference: number;
  skippedUnconfigured: number;
  emailConfigured: boolean;
  jobIds: string[];
}

export interface DispatchResult {
  configured: boolean;
  claimed: number;
  inAppSent: number;
  emailSent: number;
  retried: number;
  failed: number;
  skippedPreference: number;
  skippedUnconfigured: number;
}

export const AUDIENCE_LABEL: Record<AudienceType, string> = {
  all: 'All college members',
  students: 'All students',
  staff: 'Staff & faculty',
  batch: 'Specific batch',
  department: 'Specific department',
};

export const EVENT_KIND_LABEL: Record<NotificationEventKind, string> = {
  announcement: 'Announcement',
  exam_reminder: 'Exam reminder',
  faculty_reminder: 'Faculty reminder',
  schedule_change: 'Schedule change',
  admit_card: 'Admit card',
  exam_start: 'Exam start',
  submission_receipt: 'Submission receipt',
  result_published: 'Result published',
  reeval_deadline: 'Re-evaluation deadline',
  drive_announcement: 'Drive announcement',
  bulk_broadcast: 'Bulk broadcast',
};

export const JOB_STATUS_META: Record<
  NotificationJobStatus,
  { label: string; variant: 'default' | 'secondary' | 'destructive' | 'success' | 'warning' | 'outline' }
> = {
  scheduled: { label: 'Scheduled', variant: 'outline' },
  queued: { label: 'Queued', variant: 'default' },
  sending: { label: 'Sending', variant: 'default' },
  sent: { label: 'Sent', variant: 'success' },
  failed: { label: 'Failed', variant: 'destructive' },
  skipped_unconfigured: { label: 'Skipped (Email unset)', variant: 'warning' },
  skipped_preference: { label: 'Skipped (Muted)', variant: 'secondary' },
};

export function notifBase(orgId: string) {
  return `/orgs/${orgId}/notifications`;
}

export function isSafeInternalPath(link: string | null | undefined): link is string {
  return Boolean(link && link.startsWith('/') && !link.startsWith('//'));
}
