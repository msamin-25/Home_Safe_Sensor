import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlertOut, DeviceOut, EventOut, HouseholdOut, MemberOut, WeeklySummaryOut } from '@/lib/api';
import { DATA, DEMO_TOKEN, clock, demoFetch, resetDemo, subscribe } from './server';

const NOW = new Date('2027-03-04T15:00:00Z');
const BASE = 'https://demo.stillhot.invalid';

async function call<T = unknown>(method: string, path: string, body?: unknown, token: string | null = DEMO_TOKEN) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await demoFetch(new Request(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }));
  return { status: res.status, body: (await res.json()) as T };
}

const households = async () => (await call<HouseholdOut[]>('GET', '/api/households')).body;
const byName = async (name: string) => (await households()).find((h) => h.name === name)!;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetDemo();
});
afterEach(() => vi.useRealTimers());

describe('clock()', () => {
  it('matches the backend: "5:35 pm" in the household timezone', () => {
    expect(clock('2026-11-26T22:35:50Z', 'America/Toronto')).toBe('5:35 pm');
    expect(clock('2026-11-27T05:05:00Z', 'America/Toronto')).toBe('12:05 am');
    expect(clock('2026-11-27T05:05:00Z', 'Not/AZone')).toBe('5:05 am');
  });
});

describe('sign-in', () => {
  it('accepts only the fictional demo account', async () => {
    const bad = await call<{ detail: string }>('POST', '/api/auth/login', { email: 'amina@example.com', password: 'nope' }, null);
    expect(bad.status).toBe(401);
    expect(bad.body.detail).toBe("That email and password don't match.");
    const ok = await call<{ access_token: string }>('POST', '/api/auth/login', { email: ' Amina@Example.com ', password: 'stillhot-demo' }, null);
    expect(ok.status).toBe(200);
    expect(ok.body.access_token).toBe(DEMO_TOKEN);
  });

  it('refuses requests without the demo session', async () => {
    expect((await call('GET', '/api/households', undefined, null)).status).toBe(401);
    expect((await call('GET', '/api/households', undefined, 'forged')).status).toBe(401);
  });
});

describe('recorded week, moved to "now"', () => {
  it('serves the three fictional households with the live alert at Dad’s place', async () => {
    const list = await households();
    expect(list.map((h) => h.name)).toEqual(["Dad's place", "Aunt Grace's apartment", "Daniel's condo"]);
    const dad = list[0]!;
    expect(dad.status).toBe('attention');
    const alerts = (await call<AlertOut[]>('GET', `/api/households/${dad.id}/alerts?status=active`)).body;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.status).toBe('open');
    expect(alerts[0]!.headline).toBe("Dad's stove is still hot and no one's in the kitchen");
  });

  it('shifts timestamps so the recording ends at the visitor’s now, and re-renders clock times', async () => {
    const dad = await byName("Dad's place");
    const [device] = (await call<DeviceOut[]>('GET', `/api/households/${dad.id}/devices`)).body;
    expect(device!.last_seen_at).toBe(NOW.toISOString());
    const events = (await call<EventOut[]>('GET', `/api/households/${dad.id}/events?limit=40`)).body;
    expect(events.length).toBeGreaterThan(5);
    for (const e of events) {
      expect(Date.parse(e.ts)).toBeLessThanOrEqual(NOW.getTime());
      expect(e.text).not.toContain('{at}');
    }
    expect(events[0]!.kind).toBe('alert_family');
    expect(events[0]!.text).toBe(`At ${clock(events[0]!.ts, dad.timezone)} StillHot let Amina know.`);
    const sorted = [...events].sort((a, b) => b.ts.localeCompare(a.ts));
    expect(events.map((e) => e.id)).toEqual(sorted.map((e) => e.id));
    expect((await call<EventOut[]>('GET', `/api/households/${dad.id}/events?limit=3`)).body).toHaveLength(3);
  });

  it('keeps the self-buyer’s grammar from the backend', async () => {
    const condo = await byName("Daniel's condo");
    const events = (await call<EventOut[]>('GET', `/api/households/${condo.id}/events?limit=200`)).body;
    expect(events.some((e) => e.text.endsWith('You were in the kitchen.'))).toBe(true);
  });
});

describe('replying to the live alert applies the backend’s recorded outcome', () => {
  it.each([
    ['acknowledge', ['Amina acknowledged the alert at {at}.']],
    ['calling', ['Amina is calling at {at}.']],
    ['false_alarm', ['Alert marked as a false alarm at {at}. Thank you, this helps tune StillHot.', 'Amina marked it as a false alarm at {at}.']],
  ] as const)('%s', async (kind, texts) => {
    const dad = await byName("Dad's place");
    const seen: string[] = [];
    const unsubscribe = subscribe(dad.id, (m) => seen.push(m.type));
    const [alert] = (await call<AlertOut[]>('GET', `/api/households/${dad.id}/alerts?status=active`)).body;
    vi.setSystemTime(new Date(NOW.getTime() + 90_000)); // the visitor taps 90 s later
    const res = await call<AlertOut>('POST', `/api/alerts/${alert!.id}/acknowledge`, { kind });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'acknowledged', ack_kind: kind, headline: "Dad's stove is still hot (acknowledged)" });
    expect(res.body.acknowledged_at).toBe(new Date(NOW.getTime() + 90_000).toISOString());
    expect(res.body.opened_at).toBe(alert!.opened_at);

    const events = (await call<EventOut[]>('GET', `/api/households/${dad.id}/events?limit=5`)).body;
    const at = clock(new Date(NOW.getTime() + 90_000).toISOString(), dad.timezone);
    // The newest entries are exactly the backend's sentences for this reply, at the tap time.
    expect(new Set(events.slice(0, texts.length).map((e) => e.text))).toEqual(new Set(texts.map((t) => t.replace('{at}', at))));

    const [device] = (await call<DeviceOut[]>('GET', `/api/households/${dad.id}/devices`)).body;
    expect(device!.status_label).toBe('Attention, acknowledged');
    const summary = (await call<WeeklySummaryOut>('GET', `/api/households/${dad.id}/summary/weekly`)).body;
    const recorded = DATA.after_ack[kind].per_household[String(dad.id)]!.summary;
    expect(summary.false_alarms).toBe(recorded.false_alarms);
    expect(summary.period_end).toBe(NOW.toISOString()); // the reporting window stays put
    expect(seen).toEqual(expect.arrayContaining(['alert', 'event', 'device']));

    // First acknowledgement wins (same as the API).
    const again = await call<AlertOut>('POST', `/api/alerts/${alert!.id}/acknowledge`, { kind: 'calling' });
    expect(again.body.ack_kind).toBe(kind);
    unsubscribe();
  });

  it('rejects unknown replies and alerts', async () => {
    expect((await call('POST', '/api/alerts/8/acknowledge', { kind: 'shrug' })).status).toBe(422);
    expect((await call('POST', '/api/alerts/999/acknowledge', { kind: 'acknowledge' })).status).toBe(404);
  });
});

describe('typed actions follow the API’s rules', () => {
  it('test message: same recipients and counts the real backend returned', async () => {
    for (const h of await households()) {
      const [device] = (await call<DeviceOut[]>('GET', `/api/households/${h.id}/devices`)).body;
      const res = await call('POST', `/api/devices/${device!.id}/test-alert`);
      expect(res.status).toBe(200);
      expect(res.body).toEqual(DATA.test_alert_expected[String(device!.id)]);
      const [latest] = (await call<EventOut[]>('GET', `/api/households/${h.id}/events?limit=1`)).body;
      expect(latest!.text).toBe(`Test message sent at ${clock(NOW.toISOString(), h.timezone)}.`);
    }
  });

  it('recipients: caregivers can add and reorder; viewers cannot', async () => {
    const dad = await byName("Dad's place");
    const add = await call<MemberOut>('POST', `/api/households/${dad.id}/members`, {
      display_name: 'Priya',
      relationship: 'cousin',
      role: 'caregiver',
      receives_alerts: true,
      weekly_summary: true,
    });
    expect(add.status).toBe(201);
    expect(add.body).toMatchObject({ display_name: 'Priya', escalation_order: 3, user_id: null, email: null });
    const bad = await call('PATCH', `/api/households/${dad.id}/members/${add.body.id}`, { quiet_start: '25:00' });
    expect(bad.status).toBe(422);
    const ok = await call<MemberOut>('PATCH', `/api/households/${dad.id}/members/${add.body.id}`, { quiet_start: '22:00', quiet_end: '07:00' });
    expect(ok.body.quiet_start).toBe('22:00');
    const members = (await call<MemberOut[]>('GET', `/api/households/${dad.id}/members`)).body;
    const reversed = members.map((m) => m.id).reverse();
    const reorder = await call<MemberOut[]>('PUT', `/api/households/${dad.id}/members/order`, { member_ids: reversed });
    expect(reorder.body.map((m) => m.id)).toEqual(reversed);
    expect((await call('PUT', `/api/households/${dad.id}/members/order`, { member_ids: [999] })).status).toBe(400);

    const condo = await byName("Daniel's condo"); // Amina is a viewer here
    const denied = await call<{ detail: string }>('POST', `/api/households/${condo.id}/members`, { display_name: 'X', role: 'caregiver' });
    expect(denied.status).toBe(403);
    expect(denied.body.detail).toBe('Only caregivers can change this.');
  });

  it('consent: recorded once, shown on the household and the timeline', async () => {
    const condo = await byName("Daniel's condo");
    expect(condo.consent_recorded).toBe(false);
    expect((await call('GET', `/api/households/${condo.id}/consent`)).body).toBeNull();
    expect((await call('POST', `/api/households/${condo.id}/consent`, { parent_name: 'Daniel', method: 'in_person' })).status).toBe(422);
    const res = await call('POST', `/api/households/${condo.id}/consent`, { parent_name: 'Daniel', method: 'in_person', confirm_explained: true });
    expect(res.status).toBe(201);
    expect((await byName("Daniel's condo")).consent_recorded).toBe(true);
    const [latest] = (await call<EventOut[]>('GET', `/api/households/${condo.id}/events?limit=1`)).body;
    expect(latest!.text).toBe(`You agreed to StillHot at ${clock(NOW.toISOString(), condo.timezone)}.`);
  });

  it('unknown routes and households are 404', async () => {
    expect((await call('GET', '/api/nope')).status).toBe(404);
    expect((await call('GET', '/api/households/999')).status).toBe(404);
  });

  it('reloading starts the demo over', async () => {
    const condo = await byName("Daniel's condo");
    await call('POST', `/api/households/${condo.id}/consent`, { parent_name: 'Daniel', method: 'phone', confirm_explained: true });
    resetDemo();
    expect((await byName("Daniel's condo")).consent_recorded).toBe(false);
  });
});
