import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';

export const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8081/api/v1';

export const apiClient = axios.create({
  baseURL: BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 12000,
});

// Attach JWT Access Token and Correlation-Id if present
apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem('sim_accessToken');
  if (token && config.headers && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (config.headers && !config.headers['Accept-Language']) {
    config.headers['Accept-Language'] = 'vi';
  }
  return config;
});

// Do not force-redirect on 401 so the simulator displays real HTTP error responses inline
apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => Promise.reject(error)
);

export function extractErrorPayload(err: unknown): {
  status: number;
  headers: Record<string, string>;
  data: unknown;
  message: string;
} {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status ?? 0;
    const rawHeaders = (err.response?.headers ?? {}) as Record<string, unknown>;
    const headers: Record<string, string> = {};
    Object.entries(rawHeaders).forEach(([k, v]) => {
      if (typeof v === 'string') headers[k] = v;
    });
    const data = err.response?.data ?? {
      success: false,
      errorCode: err.code || 'NETWORK_ERROR',
      message: err.message || 'Không thể kết nối đến Edge API Gateway (8081)',
    };
    const msg =
      typeof data === 'object' && data !== null && 'message' in data
        ? String((data as { message?: unknown }).message)
        : err.message;
    return { status, headers, data, message: msg };
  }
  return {
    status: 0,
    headers: {},
    data: { message: err instanceof Error ? err.message : 'Unknown error' },
    message: err instanceof Error ? err.message : 'Unknown error',
  };
}
