import axios from 'axios';
import { deviceHeaders } from '../lib/device';
import { logger } from '../lib/logger';

const API_URL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
    baseURL: API_URL,
    headers: {
        'Content-Type': 'application/json',
    },
});

api.interceptors.request.use(
    async (config) => {
        const token = localStorage.getItem('token');
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
            // Staff devices are recorded too (admin → Security).
            for (const [k, v] of Object.entries(await deviceHeaders())) config.headers.set(k, v);
        }
        logger.debug(`Forge API Request: ${(config.method || 'get').toUpperCase()} ${config.url}`, config.data);
        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

api.interceptors.response.use(
    (response) => {
        logger.debug(`Forge API Response: ${response.status} ${response.config?.url}`);
        return response;
    },
    (error) => {
        // The API sends errors as { error: string } or { error: { code, message } }. Pages render
        // `response.data.error` as text, so make it a string (keeping the code) before they see it.
        const data = error.response?.data;
        if (data && data.error && typeof data.error === 'object') {
            data.errorCode = data.error.code;
            data.error = data.error.message || data.error.code || 'Something went wrong';
        }
        if (error.response?.status === 429 && data && typeof data === 'object' && !data.error) {
            data.error = 'Too many requests. Wait a minute and try again.';
        }
        logger.error(`Forge API Error [${error.response?.status ?? 'NETWORK'}]: ${data?.error || error.message}`, {
            url: error.config?.url,
            method: error.config?.method,
            code: data?.errorCode || data?.code,
            requestId: data?.requestId || error.response?.headers?.['x-request-id'],
        });
        // A 401 on a signed-in call means the session ended: back to the login page. A 401 from the
        // sign-in request itself is just a wrong password; the login form shows it.
        const isSignIn = String(error.config?.url ?? '').includes('/auth/signin');
        if (error.response?.status === 401 && !isSignIn) {
            localStorage.removeItem('token');
            if (window.location.pathname !== '/login') window.location.href = '/login';
        }
        return Promise.reject(error);
    }
);

export default api;
