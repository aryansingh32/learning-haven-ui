// Typed API helpers for W6 exam delivery endpoints (/campus/v1/my/attempts/:id/*).
// Kept inside components/exam so campus.service.ts stays untouched.

import axios from 'axios';
import { addDeviceHeaders } from '@/lib/device';
import { ensureValidAccessToken, getAccessToken } from '@/lib/authSession';
import type { OfflineBatchEntry } from './deliveryStore';

const CAMPUS_BASE_URL = (import.meta.env.VITE_CAMPUS_API_URL || '/campus/v1').replace(/\/+$/, '');

const deliveryClient = axios.create({ baseURL: CAMPUS_BASE_URL, timeout: 15_000 });

deliveryClient.interceptors.request.use(async (config) => {
  const token = (await ensureValidAccessToken()) || getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
    await addDeviceHeaders(config.headers as unknown as Record<string, string>);
  }
  return config;
});

export interface ScratchpadState {
  attemptId: string;
  content: string;
  updatedAt: string | null;
}

export interface QuestionTimerState {
  attemptId: string;
  questionId: string;
  startedAt: string | null;
  secondsLimit: number | null;
  remainingSeconds: number | null;
  expired: boolean;
  expiredAt: string | null;
  serverNow: string;
}

export interface LanguageVariant {
  body: string;
  options: Array<{ id: string; text: string }> | null;
  hasTranslation: boolean;
  resolvedLanguage: string;
}

export interface LanguageSwitchResponse {
  language: string;
  availableLanguages: string[];
  variants: Record<string, LanguageVariant>;
}

export interface SyncBatchResponse {
  synced: number;
  locked: number;
  rejected: number;
  closed: boolean;
  syncedAt: string | null;
  results: Array<{
    questionId: string;
    status: 'saved' | 'locked' | 'rejected' | 'closed';
    answerStatus?: string;
    message?: string;
  }>;
}

export async function fetchExamScratchpad(attemptId: string): Promise<ScratchpadState> {
  const { data } = await deliveryClient.get<ScratchpadState>(`/my/attempts/${attemptId}/scratchpad`);
  return data;
}

export async function saveExamScratchpad(attemptId: string, content: string): Promise<ScratchpadState> {
  const { data } = await deliveryClient.put<ScratchpadState>(`/my/attempts/${attemptId}/scratchpad`, { content });
  return data;
}

export async function syncOfflineBatch(attemptId: string, items: OfflineBatchEntry[]): Promise<SyncBatchResponse> {
  const { data } = await deliveryClient.post<SyncBatchResponse>(`/my/attempts/${attemptId}/sync-batch`, { items });
  return data;
}

export async function fetchQuestionTimer(attemptId: string, questionId: string): Promise<QuestionTimerState> {
  const { data } = await deliveryClient.get<QuestionTimerState>(`/my/attempts/${attemptId}/question-timer/${questionId}`);
  return data;
}

export async function startQuestionTimer(attemptId: string, questionId: string, secondsLimit?: number): Promise<QuestionTimerState> {
  const { data } = await deliveryClient.post<QuestionTimerState>(
    `/my/attempts/${attemptId}/question-timer/${questionId}`,
    secondsLimit ? { secondsLimit } : {},
  );
  return data;
}

export async function switchExamLanguage(attemptId: string, language: string): Promise<LanguageSwitchResponse> {
  const { data } = await deliveryClient.post<LanguageSwitchResponse>(`/my/attempts/${attemptId}/language`, { language });
  return data;
}

export async function fetchExamPayloadMode(attemptId: string, lowBandwidth: boolean): Promise<unknown> {
  const { data } = await deliveryClient.get(`/my/attempts/${attemptId}/payload?lowBandwidth=${lowBandwidth ? '1' : '0'}`);
  return data;
}
