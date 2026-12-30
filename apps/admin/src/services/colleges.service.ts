import axios from 'axios';
import { logger } from '../lib/logger';

/**
 * Forge staff's controls over colleges (the SaaS side of Forge Campus).
 * Talks to the Campus API's /platform endpoints with the admin's own sign-in;
 * the Campus API and the database both check that the caller is Forge staff.
 */
const CAMPUS_API = (import.meta.env.VITE_CAMPUS_API_URL || '/campus/v1').replace(/\/+$/, '');

const campus = axios.create({ baseURL: CAMPUS_API, headers: { 'Content-Type': 'application/json' } });
campus.interceptors.request.use((config) => {
    const token = localStorage.getItem('token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
    logger.debug(`Campus API Request: ${(config.method || 'get').toUpperCase()} ${config.url}`, config.data);
    return config;
});
campus.interceptors.response.use(
    (r) => {
        logger.debug(`Campus API Response: ${r.status} ${r.config?.url}`);
        return r;
    },
    (error) => {
        const msg = error.response?.data?.error;
        const text = typeof msg === 'string' ? msg : error.message;
        logger.error(`Campus API Error [${error.response?.status ?? 'NETWORK'}]: ${text}`, {
            url: error.config?.url,
            method: error.config?.method,
            code: error.response?.data?.code,
            requestId: error.response?.data?.requestId || error.response?.headers?.['x-request-id'],
        });
        return Promise.reject(new Error(text));
    }
);

export type CollegeStatus = 'active' | 'suspended' | 'archived';

export interface CollegeSummary {
    id: string;
    slug: string;
    name: string;
    status: CollegeStatus;
    seatLimit: number | null;
    createdAt: string;
    students: number;
    staff: number;
    pendingRoster: number;
    ownerEmail: string | null;
    assignments: number;
    attempts30d: number;
    lastActivityAt: string | null;
}

export interface CollegeDetail extends CollegeSummary {
    staffMembers: { userId: string; name: string | null; email: string; role: string; status: string }[];
    batches: { id: string; name: string; students: number }[];
}

export interface Licence {
    id: string;
    courseId: string | null;
    courseTitle: string | null;
    startsAt: string;
    endsAt: string | null;
    note: string | null;
    active: boolean;
}

export interface CollegeModuleState {
    id: string;
    name: string;
    featureFlag: string | null;
    alwaysOn: boolean;
    enabled: boolean;
    globalEnabled: boolean;
    orgOverride: boolean | null;
    limits: Record<string, unknown>;
    defaults: Record<string, unknown>;
    usage30d: Record<string, number>;
    extDependencies: string[];
}

export interface CollegeModulesResponse {
    orgId: string;
    controlsAvailable?: boolean;
    modules: CollegeModuleState[];
}

export const collegesService = {
    list: async () => (await campus.get<CollegeSummary[]>('/platform/colleges')).data,
    get: async (id: string) => (await campus.get<CollegeDetail>(`/platform/colleges/${id}`)).data,
    create: async (data: {
        name: string;
        slug: string;
        ownerEmail: string;
        ownerName?: string;
        ownerPassword?: string;
        seatLimit: number | null;
    }) => (await campus.post<{ id: string; slug: string; name: string; ownerAccountCreated?: boolean }>('/platform/colleges', data)).data,
    resetCredentials: async (
        id: string,
        data: { userId?: string; mode: 'set_password' | 'send_recovery'; password?: string }
    ) => (await campus.post<{ ok: boolean; mode: 'set_password' | 'send_recovery'; userId: string; email: string; role: string }>(
        `/platform/colleges/${id}/credentials/reset`,
        data
    )).data,
    update: async (id: string, data: { name?: string; seatLimit?: number | null; status?: CollegeStatus }) =>
        (await campus.patch<CollegeSummary>(`/platform/colleges/${id}`, data)).data,
    licences: async (id: string) => (await campus.get<Licence[]>(`/platform/colleges/${id}/licences`)).data,
    grantLicence: async (id: string, data: { courseId: string | null; endsAt: string | null; note: string | null }) =>
        (await campus.post(`/platform/colleges/${id}/licences`, data)).data,
    revokeLicence: async (id: string, licenceId: string) => { await campus.delete(`/platform/colleges/${id}/licences/${licenceId}`); },
    premiumCourses: async () => (await campus.get<{ id: string; title: string; isPremium: boolean }[]>('/platform/courses')).data,
    modules: async (id: string) => (await campus.get<CollegeModulesResponse>(`/platform/colleges/${id}/modules`)).data,
    updateModule: async (
        id: string,
        moduleId: string,
        data: { enabled?: boolean; limits?: Record<string, unknown>; defaults?: Record<string, unknown> }
    ) => (await campus.put(`/platform/colleges/${id}/modules/${moduleId}`, data)).data,
};

/** A college's Campus portal address (its staff sign in there; students use the Forge app). */
export const collegePortalUrl = (slug: string) => {
    if (import.meta.env.VITE_CAMPUS_PORTAL_URL) {
        return import.meta.env.VITE_CAMPUS_PORTAL_URL.replace('{slug}', slug);
    }
    if (typeof window !== 'undefined') {
        const { protocol, hostname } = window.location;
        const host = hostname.toLowerCase();
        if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) {
            return `${protocol}//${slug}.${host}.nip.io:5175`;
        }
        const nip = /^(?:[a-z0-9-]+\.)?((?:\d{1,3}\.){3}\d{1,3}\.(?:nip|sslip)\.io)$/i.exec(host);
        if (nip) {
            return `${protocol}//${slug}.${nip[1]}:5175`;
        }
    }
    return `http://${slug}.localhost:5175`;
};
