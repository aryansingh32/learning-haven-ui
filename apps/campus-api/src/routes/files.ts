// Private Supabase Storage file routes (uploads, metadata, short-lived signed URLs, soft-delete).
// Mounted at /campus/v1/orgs/:orgId/files and /campus/v1/my/files (student answer/objection uploads).

import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { userOf } from '../auth';
import { asSystem, asUser } from '../db';
import { badRequest, forbidden, notFound } from '../errors';
import { requireAnyPermission } from '../permissions';
import {
  buildObjectKey,
  DEFAULT_STORAGE_BUCKET,
  FILE_PURPOSES,
  getStorageAdapter,
  storageStatus,
  validateFileMagicBytes,
  validateUploadMeta,
} from '../services/storage';

const uuid = z.string().uuid();
const orgIdOf = (req: { params: Record<string, string> }) => uuid.parse(req.params.orgId);

const uploadSchema = z.object({
  purpose: z.enum(FILE_PURPOSES),
  entityType: z.enum(['question', 'attempt_answer', 'assignment', 'objection', 'incident', 'scorecard']),
  entityId: uuid.nullable().optional(),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(3).max(120),
  /** Base64-encoded file payload (max ~2MB raw inline over JSON; larger files go via direct signed bucket upload). */
  contentBase64: z.string().min(1).max(2_850_000),
  retentionDays: z.number().int().min(1).max(3650).optional(),
});

const STUDENT_ALLOWED_PURPOSES = new Set([
  'answer_file',
  'answer_pdf',
  'answer_image',
  'answer_handwritten',
  'answer_audio',
  'answer_video',
  'lab_record',
  'project_report',
  'objection_evidence',
]);

export const filesRouter = Router({ mergeParams: true });

filesRouter.get('/status', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [
    'content.create', 'assessments.create', 'assessments.grade', 'assessments.invigilate', 'reports.view', 'org.manage',
  ]);
  res.json(storageStatus());
});

filesRouter.get('/', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  await requireAnyPermission(userId, orgId, [
    'content.create', 'assessments.create', 'assessments.grade', 'assessments.invigilate', 'audit.view', 'org.manage',
  ]);
  const purpose = typeof req.query.purpose === 'string' && req.query.purpose.trim() ? req.query.purpose.trim() : null;
  const entityType = typeof req.query.entityType === 'string' && req.query.entityType.trim() ? req.query.entityType.trim() : null;
  const entityId = typeof req.query.entityId === 'string' && req.query.entityId.trim() ? uuid.parse(req.query.entityId.trim()) : null;

  const rows = await asUser(userId, async (db) => (await db.query(
    `select id, org_id as "orgId", owner_user_id as "ownerUserId", purpose, entity_type as "entityType",
            entity_id as "entityId", bucket, original_name as "originalName", mime_type as "mimeType",
            size_bytes::int as "sizeBytes", sha256_hex as "sha256Hex", storage_provider as "storageProvider",
            status, retention_until as "retentionUntil", created_at as "createdAt"
       from campus.stored_files
      where org_id = $1
        and status <> 'deleted'
        and ($2::text is null or purpose = $2)
        and ($3::text is null or entity_type = $3)
        and ($4::uuid is null or entity_id = $4)
      order by created_at desc
      limit 200`,
    [orgId, purpose, entityType, entityId]
  )).rows);
  res.json({ items: rows });
});

filesRouter.post('/upload', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const body = uploadSchema.parse(req.body);

  if (STUDENT_ALLOWED_PURPOSES.has(body.purpose)) {
    const isMember = await asUser(userId, async (db) => (await db.query(
      `select 1 from campus.org_memberships where org_id = $1 and user_id = $2 and status = 'active'`,
      [orgId, userId]
    )).rowCount);
    if (!isMember) throw forbidden('You do not belong to this college.');
  } else {
    await requireAnyPermission(userId, orgId, ['content.create', 'assessments.create', 'assessments.grade', 'assessments.invigilate', 'org.manage']);
  }

  const cleanedB64 = body.contentBase64.replace(/\s+/g, '');
  if (!cleanedB64 || cleanedB64.length % 4 !== 0 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(cleanedB64)) {
    throw badRequest('Invalid base64 file content.');
  }
  const buffer = Buffer.from(cleanedB64, 'base64');
  validateUploadMeta(body.purpose, body.mimeType, buffer.length);
  const magic = validateFileMagicBytes(buffer, body.mimeType);
  if (!magic.ok) throw badRequest(magic.reason);

  const adapter = getStorageAdapter();
  const fileId = crypto.randomUUID();
  const sha256Hex = crypto.createHash('sha256').update(buffer).digest('hex');
  const objectKey = buildObjectKey(orgId, body.purpose, fileId, body.fileName);
  const retentionUntil = body.retentionDays
    ? new Date(Date.now() + body.retentionDays * 86_400_000).toISOString()
    : null;

  await adapter.upload(DEFAULT_STORAGE_BUCKET, objectKey, buffer, body.mimeType);

  let created;
  try {
    created = await asSystem(async (db) => (await db.query(
      `insert into campus.stored_files
         (id, org_id, owner_user_id, purpose, entity_type, entity_id, bucket, object_key,
          original_name, mime_type, size_bytes, sha256_hex, storage_provider, status, retention_until)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'active', $14)
       returning id, org_id as "orgId", owner_user_id as "ownerUserId", purpose, entity_type as "entityType",
                 entity_id as "entityId", bucket, original_name as "originalName", mime_type as "mimeType",
                 size_bytes::int as "sizeBytes", sha256_hex as "sha256Hex", storage_provider as "storageProvider",
                 status, retention_until as "retentionUntil", created_at as "createdAt"`,
      [
        fileId, orgId, userId, body.purpose, body.entityType, body.entityId ?? null,
        DEFAULT_STORAGE_BUCKET, objectKey, body.fileName, body.mimeType, buffer.length,
        sha256Hex, adapter.provider, retentionUntil,
      ]
    )).rows[0]);
  } catch (err) {
    await adapter.remove(DEFAULT_STORAGE_BUCKET, objectKey).catch(() => {});
    throw err;
  }

  res.status(201).json(created);
});

filesRouter.get('/:fileId/download-url', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const fileId = uuid.parse(req.params.fileId);

  const row = await asUser(userId, async (db) => (await db.query<{
    id: string; org_id: string; owner_user_id: string; purpose: string; entity_id: string | null;
    bucket: string; object_key: string; original_name: string; mime_type: string; size_bytes: number;
  }>(
    `select id, org_id, owner_user_id, purpose, entity_id, bucket, object_key, original_name, mime_type, size_bytes
       from campus.stored_files
      where id = $1 and org_id = $2 and status = 'active'`,
    [fileId, orgId]
  )).rows[0]);
  if (!row) throw notFound('File not found.');

  // Audit sensitive evidence access using campus.evidence_access_logs schema.
  if (row.purpose === 'incident_evidence' || row.purpose === 'objection_evidence' || row.purpose === 'viva_recording') {
    const targetType = row.purpose === 'incident_evidence'
      ? 'incident_bundle'
      : row.purpose === 'viva_recording'
        ? 'recording'
        : 'answer_script';
    await asSystem((db) => db.query(
      `insert into campus.evidence_access_logs (org_id, actor_id, target_type, target_id, subject_user_id, action, reason)
       values ($1, $2, $3, $4, $5, 'download', $6)`,
      [orgId, userId, targetType, row.id, row.owner_user_id, `Signed download URL for ${row.purpose}`]
    ));
  }

  const adapter = getStorageAdapter();
  const signed = await adapter.createSignedDownloadUrl(row.bucket, row.object_key, 300);
  res.json({
    fileId: row.id,
    fileName: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    ...signed,
  });
});

filesRouter.delete('/:fileId', async (req, res) => {
  const userId = userOf(req);
  const orgId = orgIdOf(req);
  const fileId = uuid.parse(req.params.fileId);

  const row = await asUser(userId, async (db) => (await db.query<{
    id: string; owner_user_id: string; purpose: string; bucket: string; object_key: string;
  }>(
    `select id, owner_user_id, purpose, bucket, object_key
       from campus.stored_files
      where id = $1 and org_id = $2 and status = 'active'`,
    [fileId, orgId]
  )).rows[0]);
  if (!row) throw notFound('File not found.');

  if (row.owner_user_id !== userId) {
    await requireAnyPermission(userId, orgId, ['org.manage', 'content.create', 'assessments.create']);
  }
  if (row.purpose === 'incident_evidence') {
    throw forbidden('Incident evidence files cannot be deleted directly; use retention policies.');
  }

  const adapter = getStorageAdapter();
  await adapter.remove(row.bucket, row.object_key);
  await asSystem((db) => db.query(
    `update campus.stored_files set status = 'deleted', deleted_at = now(), updated_at = now() where id = $1 and org_id = $2`,
    [row.id, orgId]
  ));
  res.status(204).end();
});
