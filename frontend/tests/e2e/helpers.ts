import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { APIRequestContext, Page } from '@playwright/test';

export const API = 'http://localhost:8010';

export async function setSpeed(page: Page, key: 'End' | 'Home' = 'End') {
  await page.getByRole('slider', { name: 'Speed' }).press(key);
}

export async function demoToken(request: APIRequestContext): Promise<string> {
  const r = await request.post(`${API}/api/auth/login`, { data: { email: 'amina@example.com', password: 'stillhot-demo' } });
  return ((await r.json()) as { access_token: string }).access_token;
}

export function vector(id: string): { samples: Array<Record<string, unknown>> } {
  const here = dirname(fileURLToPath(import.meta.url));
  return JSON.parse(readFileSync(join(here, '../../../shared/vectors', `${id}.json`), 'utf8'));
}

/** Push a golden-vector trace into a household's simulated device until `untilT`. */
export async function playVectorIntoDevice(request: APIRequestContext, token: string, deviceId: number, id: string, untilT: number) {
  for (const s of vector(id).samples) {
    if ((s.t as number) > untilT) break;
    await request.post(`${API}/api/sim/devices/${deviceId}/samples`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { t: s.t, surface_c: s.surface_c, ambient_c: s.ambient_c, presence: s.presence },
    });
  }
}
