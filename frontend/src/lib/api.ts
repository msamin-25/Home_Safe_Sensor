/**
 * Typed API client generated from the backend's OpenAPI document
 * (npm run gen:api → src/lib/api-types.ts).
 */
import createClient, { type Middleware } from 'openapi-fetch';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { components, paths } from './api-types';

const RAW_API_URL = import.meta.env.VITE_API_URL as string | undefined;

/**
 * Online demo (static hosting such as Vercel, where there is no backend): a production build
 * without VITE_API_URL, or VITE_API_URL=demo. The family app is then answered by an in-browser
 * recording of the real backend (src/features/demo), and no API requests leave the browser.
 */
export const DEMO_MODE: boolean = RAW_API_URL === 'demo' || (!RAW_API_URL && import.meta.env.PROD);

export const API_URL: string = DEMO_MODE ? 'https://demo.stillhot.invalid' : (RAW_API_URL ?? 'http://localhost:8000');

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

/** In the online demo, requests are answered in the browser (the demo module loads on first use). */
const demoFetch = async (request: Request): Promise<Response> => (await import('@/features/demo/server')).demoFetch(request);

export const api = createClient<paths>({ baseUrl: API_URL, ...(DEMO_MODE ? { fetch: demoFetch } : {}) });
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

/** Is a real backend reachable? Cached for 10 s; never throws. Always false in the online demo. */
export async function backendAvailable(timeoutMs = 1500): Promise<boolean> {
  if (DEMO_MODE) return false;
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
