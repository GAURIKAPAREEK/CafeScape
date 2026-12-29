import { env } from '@/config/env';
import type { ApiError } from '@/types';

type QueryValue = string | number | boolean | null | undefined;

interface RequestOptions extends Omit<RequestInit, 'body'> {
  query?: Record<string, QueryValue>;
  body?: unknown;
  timeoutMs?: number;
}

let authTokenProvider: (() => Promise<string | null> | string | null) | null = null;

export function setAuthTokenProvider(provider: () => Promise<string | null> | string | null) {
  authTokenProvider = provider;
}

function buildUrl(endpoint: string, query?: Record<string, QueryValue>): string {
  const base = env.apiBaseUrl || '';
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = new URL(`${base}${path}`, window.location.origin);

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }
  }

  return env.apiBaseUrl ? url.toString() : `${url.pathname}${url.search}`;
}

export async function apiRequest<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { query, body, timeoutMs = 70000, headers, ...rest } = options;
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  const token = await authTokenProvider?.();
  const mergedHeaders = new Headers(headers);
  if (body !== undefined && !mergedHeaders.has('Content-Type')) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    mergedHeaders.set('Authorization', `Bearer ${token}`);
  }

  try {
    const response = await fetch(buildUrl(endpoint, query), {
      ...rest,
      headers: mergedHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    if (!response.ok) {
      let message = `Request failed (${response.status})`;
      let details: Record<string, unknown> | undefined;
      try {
        const errorJson = (await response.json()) as { detail?: string; message?: string };
        message = errorJson.detail || errorJson.message || message;
        details = errorJson as Record<string, unknown>;
      } catch {
        // Non-JSON error response
      }
      const err: ApiError = { status: response.status, message, details };
      throw err;
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') {
      const timeoutErr: ApiError = {
        status: 408,
        code: 'TIMEOUT',
        message: 'The request timed out. Please try again.',
      };
      throw timeoutErr;
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}
