// Private object storage abstraction for Forge Campus assessment files.
// - Production: uses private Supabase Storage bucket (`campus-assessment-files`)
//   with SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (short-lived signed URLs only).
//   Fails closed with 503 STORAGE_UNCONFIGURED when keys are missing — never fakes success.
// - Local development / test: optional explicit LocalFsStorageAdapter writing to
//   CAMPUS_LOCAL_STORAGE_DIR (or os.tmpdir()/forge-campus-storage-test when NODE_ENV==='test'),
//   strictly disallowed in NODE_ENV==='production'.
// - Every upload is validated by extension, declared MIME allowlist, size limit,
//   AND magic-byte sniffing to reject spoofed executables/HTML/SVG XSS payloads.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { env } from '../env';
import { HttpError } from '../errors';

export const DEFAULT_STORAGE_BUCKET = 'campus-assessment-files';

export const FILE_PURPOSES = [
  'question_image',
  'question_video',
  'question_attachment',
  'question_audio',
  'answer_file',
  'answer_pdf',
  'answer_image',
  'answer_handwritten',
  'answer_audio',
  'answer_video',
  'lab_record',
  'project_report',
  'viva_recording',
  'objection_evidence',
  'incident_evidence',
] as const;

export type FilePurpose = (typeof FILE_PURPOSES)[number];

export interface PurposeRule {
  maxBytes: number;
  allowedMimes: string[];
}

const MB = 1024 * 1024;
const DOC_MIMES = ['application/pdf', 'text/plain', 'text/csv', 'application/zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
const IMG_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const AUDIO_MIMES = ['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm', 'audio/ogg'];
const VIDEO_MIMES = ['video/mp4', 'video/webm'];

export const PURPOSE_RULES: Record<FilePurpose, PurposeRule> = {
  question_image:      { maxBytes: 10 * MB, allowedMimes: IMG_MIMES },
  question_video:      { maxBytes: 50 * MB, allowedMimes: VIDEO_MIMES },
  question_audio:      { maxBytes: 25 * MB, allowedMimes: AUDIO_MIMES },
  question_attachment: { maxBytes: 20 * MB, allowedMimes: [...DOC_MIMES, ...IMG_MIMES] },
  answer_file:         { maxBytes: 20 * MB, allowedMimes: [...DOC_MIMES, ...IMG_MIMES] },
  answer_pdf:          { maxBytes: 20 * MB, allowedMimes: ['application/pdf'] },
  answer_image:        { maxBytes: 10 * MB, allowedMimes: IMG_MIMES },
  answer_handwritten:  { maxBytes: 15 * MB, allowedMimes: ['application/pdf', ...IMG_MIMES] },
  answer_audio:        { maxBytes: 25 * MB, allowedMimes: AUDIO_MIMES },
  answer_video:        { maxBytes: 50 * MB, allowedMimes: VIDEO_MIMES },
  lab_record:          { maxBytes: 25 * MB, allowedMimes: [...DOC_MIMES, ...IMG_MIMES] },
  project_report:      { maxBytes: 50 * MB, allowedMimes: [...DOC_MIMES, ...IMG_MIMES] },
  viva_recording:      { maxBytes: 50 * MB, allowedMimes: [...AUDIO_MIMES, ...VIDEO_MIMES] },
  objection_evidence:  { maxBytes: 15 * MB, allowedMimes: ['application/pdf', ...IMG_MIMES, 'text/plain'] },
  incident_evidence:   { maxBytes: 25 * MB, allowedMimes: ['application/pdf', ...IMG_MIMES, ...VIDEO_MIMES, 'text/plain'] },
};

/** Reject dangerous executable/HTML/script magic bytes and verify header matches declared MIME. */
export function validateFileMagicBytes(buffer: Buffer, declaredMime: string): { ok: true } | { ok: false; reason: string } {
  if (buffer.length === 0) return { ok: false, reason: 'File is empty.' };
  const hex = buffer.subarray(0, 16).toString('hex');
  // Block ELF, PE/MZ, Mach-O, HTML/SVG scripts universally.
  if (hex.startsWith('7f454c46') || hex.startsWith('4d5a') || hex.startsWith('cafebabe') || hex.startsWith('feedface') || hex.startsWith('feedfacf')) {
    return { ok: false, reason: 'Executable binaries are not permitted.' };
  }
  const headText = buffer.subarray(0, 256).toString('utf8').trimStart().toLowerCase();
  if (headText.startsWith('<!doctype html') || headText.startsWith('<html') || headText.startsWith('<script') || headText.startsWith('<svg')) {
    return { ok: false, reason: 'Active HTML/SVG markup is not permitted.' };
  }

  switch (declaredMime) {
    case 'application/pdf':
      return buffer.subarray(0, 5).toString('ascii') === '%PDF-'
        ? { ok: true }
        : { ok: false, reason: 'File header does not match PDF format.' };
    case 'image/png':
      return hex.startsWith('89504e470d0a1a0a')
        ? { ok: true }
        : { ok: false, reason: 'File header does not match PNG format.' };
    case 'image/jpeg':
      return hex.startsWith('ffd8ff')
        ? { ok: true }
        : { ok: false, reason: 'File header does not match JPEG format.' };
    case 'image/gif':
      return headText.startsWith('gif87a') || headText.startsWith('gif89a')
        ? { ok: true }
        : { ok: false, reason: 'File header does not match GIF format.' };
    case 'image/webp':
      return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP'
        ? { ok: true }
        : { ok: false, reason: 'File header does not match WebP format.' };
    case 'application/zip':
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      return hex.startsWith('504b0304') || hex.startsWith('504b0506') || hex.startsWith('504b0708')
        ? { ok: true }
        : { ok: false, reason: 'File header does not match ZIP/Office archive format.' };
    case 'audio/wav':
      return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WAVE'
        ? { ok: true }
        : { ok: false, reason: 'File header does not match WAV format.' };
    case 'audio/ogg':
      return buffer.subarray(0, 4).toString('ascii') === 'OggS'
        ? { ok: true }
        : { ok: false, reason: 'File header does not match OGG format.' };
    case 'audio/mpeg':
      return hex.startsWith('494433') || hex.startsWith('fffb') || hex.startsWith('fff3') || hex.startsWith('fff2')
        ? { ok: true }
        : { ok: false, reason: 'File header does not match MP3 format.' };
    case 'audio/mp4':
    case 'video/mp4':
      return buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp'
        ? { ok: true }
        : { ok: false, reason: 'File header does not match MP4 format.' };
    case 'audio/webm':
    case 'video/webm':
      return hex.startsWith('1a45dfa3')
        ? { ok: true }
        : { ok: false, reason: 'File header does not match WebM format.' };
    case 'text/plain':
    case 'text/csv':
      return buffer.includes(0)
        ? { ok: false, reason: 'Binary NUL byte detected in text/CSV file.' }
        : { ok: true };
    default:
      return { ok: false, reason: `Unsupported MIME type: ${declaredMime}.` };
  }
}

export function sanitizeFilename(name: string): string {
  const base = path.basename(name).replace(/[^\w.\- ()]/g, '_').replace(/\s+/g, '_');
  return (base || 'file').slice(0, 120);
}

export function buildObjectKey(orgId: string, purpose: FilePurpose, fileId: string, originalName: string): string {
  return `org/${orgId}/${purpose}/${fileId}/${sanitizeFilename(originalName)}`;
}

export function validateUploadMeta(purpose: FilePurpose, mimeType: string, sizeBytes: number) {
  const rule = PURPOSE_RULES[purpose];
  if (!rule.allowedMimes.includes(mimeType)) {
    throw new HttpError(400, `File type "${mimeType}" is not allowed for ${purpose}. Allowed: ${rule.allowedMimes.join(', ')}`);
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > rule.maxBytes) {
    throw new HttpError(400, `File size must be between 1 byte and ${Math.round(rule.maxBytes / MB)} MB for ${purpose}.`);
  }
}

export interface StorageAdapter {
  readonly provider: 'supabase' | 'local_dev';
  upload(bucket: string, objectKey: string, data: Buffer, mimeType: string): Promise<void>;
  createSignedDownloadUrl(bucket: string, objectKey: string, expiresInSec?: number): Promise<{ url: string; expiresInSec: number }>;
  remove(bucket: string, objectKey: string): Promise<void>;
}

class SupabaseStorageAdapter implements StorageAdapter {
  readonly provider = 'supabase' as const;
  private readonly baseUrl: string;
  private readonly serviceKey: string;

  constructor(supabaseUrl: string, serviceKey: string) {
    this.baseUrl = supabaseUrl.replace(/\/+$/, '');
    this.serviceKey = serviceKey;
  }

  private headers(extra: Record<string, string> = {}) {
    return {
      Authorization: `Bearer ${this.serviceKey}`,
      apikey: this.serviceKey,
      ...extra,
    };
  }

  async upload(bucket: string, objectKey: string, data: Buffer, mimeType: string): Promise<void> {
    const encodedKey = objectKey.split('/').map(encodeURIComponent).join('/');
    const res = await fetch(`${this.baseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedKey}`, {
      method: 'POST',
      headers: this.headers({ 'Content-Type': mimeType, 'x-upsert': 'false' }),
      body: new Uint8Array(data),
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 200);
      throw new HttpError(502, `Storage upload failed (${res.status}): ${detail || 'upstream error'}`);
    }
  }

  async createSignedDownloadUrl(bucket: string, objectKey: string, expiresInSec = 300) {
    const encodedKey = objectKey.split('/').map(encodeURIComponent).join('/');
    const ttl = Math.min(3600, Math.max(60, expiresInSec));
    const res = await fetch(`${this.baseUrl}/storage/v1/object/sign/${encodeURIComponent(bucket)}/${encodedKey}`, {
      method: 'POST',
      headers: this.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ expiresIn: ttl }),
    });
    if (!res.ok) {
      throw new HttpError(502, `Failed to sign download URL (${res.status}).`);
    }
    const json = (await res.json()) as { signedURL?: string; signedUrl?: string };
    const signedPath = json.signedURL ?? json.signedUrl;
    if (!signedPath) throw new HttpError(502, 'Storage returned no signed URL.');
    const fullUrl = signedPath.startsWith('http')
      ? signedPath
      : `${this.baseUrl}/storage/v1${signedPath.startsWith('/') ? '' : '/'}${signedPath}`;
    return { url: fullUrl, expiresInSec: ttl };
  }

  async remove(bucket: string, objectKey: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/storage/v1/object/${encodeURIComponent(bucket)}`, {
      method: 'DELETE',
      headers: this.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prefixes: [objectKey] }),
    });
    if (!res.ok && res.status !== 404) {
      throw new HttpError(502, `Storage delete failed (${res.status}).`);
    }
  }
}

class LocalFsStorageAdapter implements StorageAdapter {
  readonly provider = 'local_dev' as const;
  constructor(private readonly rootDir: string) {}

  private resolveSafe(bucket: string, objectKey: string): string {
    const base = path.resolve(this.rootDir, bucket);
    const full = path.resolve(base, objectKey);
    if (!full.startsWith(base + path.sep)) {
      throw new HttpError(400, 'Invalid object key path.');
    }
    return full;
  }

  async upload(bucket: string, objectKey: string, data: Buffer): Promise<void> {
    const target = this.resolveSafe(bucket, objectKey);
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    await fs.promises.writeFile(target, data);
  }

  async createSignedDownloadUrl(bucket: string, objectKey: string, expiresInSec = 300) {
    const target = this.resolveSafe(bucket, objectKey);
    if (!fs.existsSync(target)) throw new HttpError(404, 'Stored file not found.');
    const sig = crypto.createHash('sha256').update(`${bucket}:${objectKey}`).digest('hex').slice(0, 16);
    return {
      url: `local-storage://${encodeURIComponent(bucket)}/${objectKey}?sig=${sig}&ttl=${expiresInSec}`,
      expiresInSec,
    };
  }

  async remove(bucket: string, objectKey: string): Promise<void> {
    const target = this.resolveSafe(bucket, objectKey);
    await fs.promises.rm(target, { force: true });
  }
}

let testOverrideAdapter: StorageAdapter | null = null;
export function setStorageAdapterForTest(adapter: StorageAdapter | null) {
  testOverrideAdapter = adapter;
}

export function getStorageAdapter(): StorageAdapter {
  if (testOverrideAdapter) return testOverrideAdapter;
  const localDir = process.env.CAMPUS_LOCAL_STORAGE_DIR;
  if (env.NODE_ENV === 'test' && !process.env.CAMPUS_TEST_USE_REMOTE_STORAGE) {
    return new LocalFsStorageAdapter(localDir || path.join(os.tmpdir(), 'forge-campus-storage-test'));
  }
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    return new SupabaseStorageAdapter(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  }
  if (env.NODE_ENV !== 'production' && localDir) {
    return new LocalFsStorageAdapter(localDir);
  }
  throw new HttpError(503, 'Private file storage is not configured (missing SUPABASE_SERVICE_ROLE_KEY).');
}

export function storageStatus() {
  if (env.NODE_ENV === 'test' && !process.env.CAMPUS_TEST_USE_REMOTE_STORAGE) {
    return { configured: true, provider: 'local_dev', bucket: DEFAULT_STORAGE_BUCKET };
  }
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    return { configured: true, provider: 'supabase', bucket: DEFAULT_STORAGE_BUCKET };
  }
  if (env.NODE_ENV !== 'production' && process.env.CAMPUS_LOCAL_STORAGE_DIR) {
    return { configured: true, provider: 'local_dev', bucket: DEFAULT_STORAGE_BUCKET };
  }
  return { configured: false, provider: 'supabase', bucket: DEFAULT_STORAGE_BUCKET };
}
