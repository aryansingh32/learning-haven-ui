export interface ApiKeyRow {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  createdBy: string | null;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface WebhookRow {
  id: string;
  name: string;
  url: string;
  secretPrefix: string;
  events: string[];
  active: boolean;
  failedCount: number;
  pendingCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookDeliveryRow {
  id: string;
  eventType: string;
  payload: Record<string, unknown>;
  status: 'queued' | 'delivered' | 'retrying' | 'failed';
  attempts: number;
  maxAttempts: number;
  nextRunAt: string;
  httpStatus: number | null;
  lastError: string | null;
  createdAt: string;
  deliveredAt: string | null;
}

export interface QueueMetric {
  id: string;
  label: string;
  queued: number;
  running: number;
  retrying: number;
  completed: number;
  failed: number;
}

export interface QueueHealthResponse {
  capturedAt: string;
  queues: QueueMetric[];
  recentFailures: Array<{
    queue: string;
    id: string;
    status: string;
    attempts: number;
    error: string;
    at: string;
  }>;
}

export interface PlanResponse {
  plan: {
    planCode: 'pilot' | 'standard' | 'pro' | 'enterprise';
    seatLimit: number | null;
    moduleBundle: string[];
    retentionDays: number;
    legalHold: boolean;
    validUntil: string | null;
    updatedAt: string | null;
    configured: boolean;
  };
  modules: Array<{ moduleId: string; enabled: boolean }>;
  canEditPlan: boolean;
}
