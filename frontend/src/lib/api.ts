/**
 * Typed API client generated from the backend's OpenAPI document
 * (npm run gen:api → src/lib/api-types.ts).
 */
import createClient, { type Middleware } from 'openapi-fetch';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { components, paths } from './api-types';

export const API_URL: string = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8000';

export type Schemas = components['schemas'];
export type HouseholdOut = Schemas['HouseholdOut'];
export type DeviceOut = Schemas['DeviceOut'];
export type EventOut = Schemas['EventOut'];
export type AlertOut = Schemas['AlertOut'];
export type MemberOut = Schemas['MemberOut'];
export type DeliveryOut = Schemas['DeliveryOut'];
export type WeeklySummaryOut = Schemas['WeeklySummaryOut'];
export type DetectorOutputApi = Schemas['DetectorOutput'];

interface AuthState {
  token: string | null;
  setToken: (t: string | null) => void;
}

export const useAuth = create<AuthState>()(
  persist((set) => ({ token: null, setToken: (token) => set({ token }) }), { name: 'stillhot-auth' }),
);

const authMiddleware: Middleware = {
  onRequest({ request }) {
    const token = useAuth.getState().token;
    if (token && !request.headers.has('Authorization')) request.headers.set('Authorization', `Bearer ${token}`);
    return request;
  },
};

export const api = createClient<paths>({ baseUrl: API_URL });
api.use(authMiddleware);

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Unwrap an openapi-fetch result or throw a friendly ApiError. */
export function unwrap<T>(res: { data?: T; error?: unknown; response: Response }): T {
  if (res.error !== undefined || res.data === undefined) {
    const detail = (res.error as { detail?: unknown } | undefined)?.detail;
    const msg = typeof detail === 'string' ? detail : 'Something went wrong. Please try again.';
    if (res.response.status === 401) useAuth.getState().setToken(null);
    throw new ApiError(msg, res.response.status);
  }
  return res.data;
}

let healthCache: { at: number; ok: boolean } | null = null;

/** Is the backend reachable? Cached for 10 s; never throws. */
export async function backendAvailable(timeoutMs = 1500): Promise<boolean> {
  if (healthCache && Date.now() - healthCache.at < 10_000) return healthCache.ok;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const r = await fetch(`${API_URL}/healthz`, { signal: ctrl.signal });
    clearTimeout(timer);
    healthCache = { at: Date.now(), ok: r.ok };
  } catch {
    healthCache = { at: Date.now(), ok: false };
  }
  return healthCache.ok;
}

export function resetHealthCache() {
  healthCache = null;
}
