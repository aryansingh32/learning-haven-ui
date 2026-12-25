import { systemEventFromResponse } from '@/features/system/systemEvents';
import { addDeviceHeaders } from '@/lib/device';
import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import { logger } from '../lib/logger';
import {
  clearStoredSession,
  ensureValidAccessToken,
  getAccessToken,
  getRefreshToken,
  refreshAccessToken,
} from '@/lib/authSession';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

const SENSITIVE_KEY_RE = /password|token|secret|otp|authorization|key|code|cookie/i;
function redactForLog(value: unknown): unknown {
  if (value == null) return value;
  let parsed = value;
  if (typeof value === 'string') {
    try { parsed = JSON.parse(value); } catch { return value.length > 200 ? `${value.slice(0, 200)}…` : value; }
  }
  if (typeof parsed !== 'object' || parsed === null) return parsed;
  if (Array.isArray(parsed)) return `[array(${parsed.length})]`;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
    out[k] = SENSITIVE_KEY_RE.test(k) ? '[REDACTED]' : (typeof v === 'object' && v !== null ? '[object]' : v);
  }
  return out;
}

class ApiService {
  private axiosInstance: AxiosInstance;

  constructor() {
    this.axiosInstance = axios.create({
      baseURL: API_BASE_URL,
      headers: {
        'Content-Type': 'application/json',
        'ngrok-skip-browser-warning': 'true',
      },
      timeout: 20_000,
    });

    this.setupInterceptors();
  }

  private setupInterceptors() {
    this.axiosInstance.interceptors.request.use(
      async (config: InternalAxiosRequestConfig) => {
        const token = (await ensureValidAccessToken()) || getAccessToken();
        if (token && config.headers) {
          config.headers.Authorization = `Bearer ${token}`;
          await addDeviceHeaders(config.headers as any);
        }
        logger.debug(`API Request: ${config.method?.toUpperCase()} ${config.url}`, redactForLog(config.data));
        return config;
      },
      (error: AxiosError) => {
        logger.error('API Request Error:', error);
        return Promise.reject(error);
      }
    );

    this.axiosInstance.interceptors.response.use(
      (response) => {
        logger.debug(`API Response: ${response.status} ${response.config.url}`);
        return response.data;
      },
      async (error: AxiosError) => {
        const status = error.response?.status;
        const responseError = (error.response?.data as { error?: string | { message?: string } })?.error;
        const message =
          (typeof responseError === 'string' ? responseError : responseError?.message) || error.message;
        const config = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

        const isAnalyticsTrack = config?.url?.includes('/analytics/track');
        const isExpectedRejection = status === 403 || status === 404;

        if (isExpectedRejection || isAnalyticsTrack) {
          logger.debug(`API Expected Rejection or Silent Error [${status}]: ${message}`, {
            url: config?.url,
          });
        } else {
          logger.error(`API Error [${status}]: ${message}`, {
            url: config?.url,
            method: config?.method,
            data: redactForLog(config?.data),
          });
        }

        if (status === 401 && config && !config._retry && getRefreshToken()) {
          const refreshed = await refreshAccessToken();

          if (refreshed) {
            config._retry = true;
            config.headers.Authorization = `Bearer ${refreshed}`;
            return this.axiosInstance.request(config);
          }
        }

        if (status === 401) {
          const msg = String(message || '').toLowerCase();
          const hadSession = Boolean(getAccessToken() || getRefreshToken());
          const refreshUnavailable = !getRefreshToken();
          const isTerminal =
            refreshUnavailable ||
            msg.includes('invalid token') ||
            msg.includes('invalid refresh') ||
            msg.includes('refresh token') ||
            msg.includes('no token');

          if (hadSession && isTerminal) {
            logger.warn('Session ended — clearing stored tokens');
            clearStoredSession();
          }
        }

        systemEventFromResponse(status, error.response?.data);

        const apiError = new Error(message) as Error & { status?: number; data?: unknown };
        apiError.status = status;
        apiError.data = error.response?.data;
        return Promise.reject(apiError);
      }
    );
  }

  get instance() {
    return this.axiosInstance;
  }
}

export const api = new ApiService().instance;
export default api;

export interface Envelope<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export async function unwrap<T>(promise: Promise<any>): Promise<T> {
  const response = await promise;
  if (!response?.success || response.data === undefined) {
    throw new Error(response?.error || 'API request failed');
  }
  return response.data;
}
