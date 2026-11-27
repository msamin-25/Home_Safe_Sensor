/**
 * In-browser demo backend for the static web build (e.g. on Vercel, where there is no API).
 *
 * It answers the family app's API calls from `demo-data.json`, a recording of the real
 * StillHot backend made by `scripts/export_demo_data.py`: the same seed households, the shared
 * detector, and the real ingest, escalation and timeline code, played through a fictional week.
 * Every timestamp is shifted so the recording's "now" becomes the visitor's "now".
 *
 * Replies to the live alert apply the backend's own recorded result. The few actions a visitor
 * types (recipients, consent, test message) follow the same rules as the API. Nothing leaves the
 * browser, and a reload starts the demo over.
 */
import type { AlertOut, DeviceOut, EventOut, HouseholdOut, MemberOut, Schemas, WeeklySummaryOut } from '@/lib/api';
import type { FeedMessage } from '@/lib/ws';
import raw from './demo-data.json';

type ConsentOut = Schemas['ConsentOut'];
type TestAlertOut = Schemas['TestAlertOut'];
type AckKind = 'acknowledge' | 'calling' | 'false_alarm';

interface PerHousehold {
  household: HouseholdOut;
  devices: DeviceOut[];
  events: EventOut[];
  alerts_active: AlertOut[];
  members: MemberOut[];
  summary: WeeklySummaryOut;
  consent: ConsentOut | null;
}
interface Snapshot {
  households: HouseholdOut[];
  per_household: Record<string, PerHousehold>;
}
interface DemoData {
  exported_at: string;
  demo_login: { email: string };
  snapshot: Snapshot;
  templates: Record<string, { test_alert: string; consent_recorded: string }>;
  after_ack: Record<AckKind, Snapshot & { alert_id: number }>;
  test_alert_expected: Record<string, TestAlertOut>;
}

export const DATA = raw as unknown as DemoData;
export const DEMO_EMAIL = DATA.demo_login.email;
export const DEMO_PASSWORD = 'stillhot-demo'; // fictional, documented demo account
export const DEMO_TOKEN = 'stillhot-demo-session';
const DEMO_USER_ID = 1; // Amina's user id in the recording
const TIME_KEYS = new Set(['ts', 'opened_at', 'acknowledged_at', 'resolved_at', 'last_seen_at', 'consented_at', 'period_start', 'period_end', 'due_at', 'sent_at']);

// ------------------------------------------------------------------------------- helpers
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** "5:12 pm" in the household's timezone (same as the backend's text.clock). */
export function clock(iso: string, tz: string): string {
  const fmt = (zone: string) =>
    new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(new Date(iso));
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = fmt(tz);
  } catch {
    parts = fmt('UTC');
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('hour')}:${get('minute')} ${get('dayPeriod').toLowerCase()}`;
}

/** Shift every timestamp in a recorded object by `ms` (in place). */
function shiftTimes(value: unknown, ms: number): void {
  if (Array.isArray(value)) value.forEach((v) => shiftTimes(v, ms));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (TIME_KEYS.has(k) && typeof v === 'string' && !Number.isNaN(Date.parse(v))) {
        (value as Record<string, unknown>)[k] = new Date(Date.parse(v) + ms).toISOString();
      } else shiftTimes(v, ms);
    }
  }
}

const render = (ev: EventOut, tz: string): EventOut => ({ ...ev, text: ev.text.replace('{at}', clock(ev.ts, tz)) });

function possessive(label: string): string {
  if (label.trim().toLowerCase() === 'you') return 'Your';
  return label.endsWith('s') ? `${label}'` : `${label}'s`;
}

/**
 * Copy what the backend changed (``after`` vs ``before``, both as recorded) onto ``target``.
 * A changed timestamp means "this happened just now", so it becomes the visitor's current time.
 * The summary's reporting window keeps the visitor's own week.
 */
function applyChanges(target: Record<string, unknown>, before: Record<string, unknown>, after: Record<string, unknown>, nowIso: string): void {
  for (const [k, v] of Object.entries(after)) {
    const b = before[k];
    if (JSON.stringify(v) === JSON.stringify(b)) continue;
    if (k === 'period_start' || k === 'period_end') continue;
    const t = target[k];
    if (TIME_KEYS.has(k)) target[k] = typeof v === 'string' ? nowIso : v;
    else if (isObject(v) && isObject(b) && isObject(t)) applyChanges(t, b, v, nowIso);
    else target[k] = clone(v);
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function applyById<T extends { id: number }>(target: T[], before: T[], after: T[], nowIso: string): T[] {
  return after.map((a) => {
    const t = target.find((x) => x.id === a.id);
    const b = before.find((x) => x.id === a.id);
    if (!t || !b) return clone(a);
    applyChanges(t as unknown as Record<string, unknown>, b as unknown as Record<string, unknown>, a as unknown as Record<string, unknown>, nowIso);
    return t;
  });
}

// --------------------------------------------------------------------------------- state
interface State {
  households: HouseholdOut[];
  per: Map<number, PerHousehold>;
  nextId: { member: number; event: number; consent: number };
}

let state: State | null = null;
const listeners = new Map<number, Set<(m: FeedMessage) => void>>();

function load(): State {
  if (state) return state;
  const shift = Date.now() - Date.parse(DATA.exported_at);
  const snap = clone(DATA.snapshot);
  shiftTimes(snap, shift);
  const per = new Map<number, PerHousehold>();
  for (const [id, p] of Object.entries(snap.per_household)) {
    p.events = p.events.map((e) => render(e, p.household.timezone));
    per.set(Number(id), p);
  }
  const all = [...per.values()];
  state = {
    households: snap.households,
    per,
    nextId: {
      member: Math.max(...all.flatMap((p) => p.members.map((m) => m.id))) + 1,
      event: Math.max(...all.flatMap((p) => p.events.map((e) => e.id))) + 1,
      consent: Math.max(0, ...all.map((p) => p.consent?.id ?? 0)) + 1,
    },
  };
  return state;
}

/** Start the demo over (tests; a page reload does the same). */
export function resetDemo(): void {
  state = null;
}

export function subscribe(householdId: number, cb: (m: FeedMessage) => void): () => void {
  const set = listeners.get(householdId) ?? new Set();
  set.add(cb);
  listeners.set(householdId, set);
  return () => set.delete(cb);
}

function emit(householdId: number, ...types: string[]): void {
  for (const type of types) for (const cb of listeners.get(householdId) ?? []) cb({ type });
}

function addEvent(p: PerHousehold, kind: string, text: string, extra: Partial<EventOut> = {}): EventOut {
  const s = load();
  const ts = new Date().toISOString();
  const ev: EventOut = {
    id: s.nextId.event++,
    household_id: p.household.id,
    device_id: null,
    alert_id: null,
    ts,
    kind,
    severity: 'info',
    text: text.replace('{at}', clock(ts, p.household.timezone)),
    data: {},
    ...extra,
  };
  p.events.unshift(ev);
  return ev;
}

function syncHousehold(p: PerHousehold): void {
  const s = load();
  s.households = s.households.map((h) => (h.id === p.household.id ? clone(p.household) : h));
}

// ------------------------------------------------------------------------------ handlers
class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly detail: unknown,
  ) {
    super(typeof detail === 'string' ? detail : 'error');
  }
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const invalid = (loc: string, msg: string) => new HttpError(422, [{ loc: ['body', loc], msg, type: 'value_error' }]);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const ROLES = ['owner', 'caregiver', 'viewer', 'parent'];

function household(id: number): PerHousehold {
  const p = load().per.get(id);
  if (!p) throw new HttpError(404, 'Household not found.');
  return p;
}

function acting(p: PerHousehold): MemberOut | undefined {
  return p.members.find((m) => m.user_id === DEMO_USER_ID);
}

function requireManager(member: MemberOut | undefined): void {
  if (member && !['owner', 'caregiver'].includes(member.role)) throw new HttpError(403, 'Only caregivers can change this.');
}

function sortedMembers(p: PerHousehold): MemberOut[] {
  return [...p.members].sort((a, b) => a.escalation_order - b.escalation_order || a.id - b.id);
}

function validateMember(body: Record<string, unknown>, partial: boolean): void {
  const name = body.display_name;
  if (!partial || name !== undefined) {
    if (typeof name !== 'string' || name.length < 1 || name.length > 80) throw invalid('display_name', 'Name must be 1 to 80 characters.');
  }
  for (const k of ['quiet_start', 'quiet_end']) {
    const v = body[k];
    if (v !== undefined && v !== null && (typeof v !== 'string' || !HHMM.test(v))) throw invalid(k, 'Use a 24-hour time like 22:00.');
  }
  if (body.role !== undefined && body.role !== null && !ROLES.includes(String(body.role))) throw invalid('role', 'Unknown role.');
  if (typeof body.relationship === 'string' && body.relationship.length > 40) throw invalid('relationship', 'Too long.');
}

const MEMBER_FIELDS = ['display_name', 'role', 'relationship', 'email', 'phone', 'receives_alerts', 'quiet_start', 'quiet_end', 'weekly_summary'] as const;

function acknowledge(alertId: number, kind: AckKind): AlertOut {
  const s = load();
  const p = [...s.per.values()].find((x) => x.alerts_active.some((a) => a.id === alertId));
  if (!p) throw new HttpError(404, 'Alert not found.');
  const alert = p.alerts_active.find((a) => a.id === alertId)!;
  if (alert.status === 'acknowledged') return alert; // first acknowledgement wins
  const nowIso = new Date().toISOString();
  const rec = DATA.after_ack[kind];
  const before = DATA.snapshot.per_household[String(p.household.id)];
  const after = rec?.alert_id === alertId ? rec.per_household[String(p.household.id)] : undefined;
  if (after && before) {
    // Apply exactly what the real backend did for this reply.
    applyChanges(p.household as unknown as Record<string, unknown>, before.household as unknown as Record<string, unknown>, after.household as unknown as Record<string, unknown>, nowIso);
    p.devices = applyById(p.devices, before.devices, after.devices, nowIso);
    p.alerts_active = applyById(p.alerts_active, before.alerts_active, after.alerts_active, nowIso);
    applyChanges(p.summary as unknown as Record<string, unknown>, before.summary as unknown as Record<string, unknown>, after.summary as unknown as Record<string, unknown>, nowIso);
    const known = new Set(before.events.map((e) => e.id));
    const fresh = after.events.filter((e) => !known.has(e.id));
    for (const ev of [...fresh].reverse()) {
      addEvent(p, ev.kind, ev.text, { device_id: ev.device_id, alert_id: ev.alert_id, severity: ev.severity, data: clone(ev.data) });
    }
  } else {
    const who = acting(p);
    Object.assign(alert, {
      status: 'acknowledged',
      ack_kind: kind,
      acknowledged_at: nowIso,
      acknowledged_by_member_id: who?.id ?? null,
      headline: `${possessive(p.household.parent_label)} stove is still hot (acknowledged)`,
    });
    const what = kind === 'calling' ? 'is calling' : kind === 'false_alarm' ? 'marked it as a false alarm' : 'acknowledged the alert';
    addEvent(p, 'alert_acknowledged', `${who?.display_name ?? 'A family member'} ${what} at {at}.`, { device_id: alert.device_id, alert_id: alert.id });
  }
  syncHousehold(p);
  emit(p.household.id, 'alert', 'event', 'device');
  return p.alerts_active.find((a) => a.id === alertId)!;
}

function testAlert(deviceId: number): TestAlertOut {
  const p = [...load().per.values()].find((x) => x.devices.some((d) => d.id === deviceId));
  if (!p) throw new HttpError(404, 'Device not found.');
  // Same as the backend: everyone who receives alerts (not the parent), in order; in-app + email.
  const recipients = sortedMembers(p).filter((m) => m.receives_alerts && m.role !== 'parent');
  addEvent(p, 'test_alert', DATA.templates[String(p.household.id)]?.test_alert ?? 'Test message sent at {at}.', { device_id: deviceId });
  emit(p.household.id, 'event');
  return {
    queued: recipients.reduce((n, m) => n + 1 + (m.email ? 1 : 0), 0),
    recipients: recipients.map((m) => m.id),
    recipient_names: recipients.map((m) => m.display_name),
  };
}

type Handler = (m: RegExpMatchArray, body: Record<string, unknown>, url: URL) => Response;
const routes: [string, RegExp, Handler][] = [
  ['GET', /^\/api\/households$/, () => json(load().households)],
  ['GET', /^\/api\/households\/(\d+)$/, (m) => json(household(+m[1]!).household)],
  ['GET', /^\/api\/households\/(\d+)\/devices$/, (m) => json(household(+m[1]!).devices)],
  [
    'GET',
    /^\/api\/households\/(\d+)\/events$/,
    (m, _b, url) => {
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') ?? 50) || 50));
      const evs = [...household(+m[1]!).events].sort((a, b) => b.ts.localeCompare(a.ts) || b.id - a.id);
      return json(evs.slice(0, limit));
    },
  ],
  ['GET', /^\/api\/households\/(\d+)\/alerts$/, (m) => json(household(+m[1]!).alerts_active)],
  ['GET', /^\/api\/households\/(\d+)\/members$/, (m) => json(sortedMembers(household(+m[1]!)))],
  ['GET', /^\/api\/households\/(\d+)\/summary\/weekly$/, (m) => json(household(+m[1]!).summary)],
  ['GET', /^\/api\/households\/(\d+)\/consent$/, (m) => json(household(+m[1]!).consent)],
  [
    'POST',
    /^\/api\/alerts\/(\d+)\/acknowledge$/,
    (m, body) => {
      const kind = body.kind as AckKind;
      if (!['acknowledge', 'calling', 'false_alarm'].includes(kind)) throw invalid('kind', 'Unknown reply.');
      return json(acknowledge(+m[1]!, kind));
    },
  ],
  ['POST', /^\/api\/devices\/(\d+)\/test-alert$/, (m) => json(testAlert(+m[1]!))],
  [
    'POST',
    /^\/api\/households\/(\d+)\/members$/,
    (m, body) => {
      const p = household(+m[1]!);
      requireManager(acting(p));
      validateMember(body, false);
      const s = load();
      const last = Math.max(0, ...p.members.map((x) => x.escalation_order));
      const member: MemberOut = {
        id: s.nextId.member++,
        household_id: p.household.id,
        user_id: null,
        display_name: String(body.display_name),
        role: String(body.role ?? 'caregiver'),
        relationship: String(body.relationship ?? ''),
        email: (body.email as string | null | undefined) ?? null,
        phone: (body.phone as string | null | undefined) ?? null,
        escalation_order: last + 1,
        receives_alerts: body.receives_alerts !== false,
        quiet_start: (body.quiet_start as string | null | undefined) ?? null,
        quiet_end: (body.quiet_end as string | null | undefined) ?? null,
        weekly_summary: body.weekly_summary !== false,
      };
      p.members.push(member);
      return json(member, 201);
    },
  ],
  [
    'PATCH',
    /^\/api\/households\/(\d+)\/members\/(\d+)$/,
    (m, body) => {
      const p = household(+m[1]!);
      const target = p.members.find((x) => x.id === +m[2]!);
      if (!target) throw new HttpError(404, 'Member not found.');
      const me = acting(p);
      if (me && me.id !== target.id) requireManager(me);
      validateMember(body, true);
      for (const k of MEMBER_FIELDS) if (k in body) (target as Record<string, unknown>)[k] = body[k];
      return json(target);
    },
  ],
  [
    'PUT',
    /^\/api\/households\/(\d+)\/members\/order$/,
    (m, body) => {
      const p = household(+m[1]!);
      requireManager(acting(p));
      const ids = Array.isArray(body.member_ids) ? (body.member_ids as number[]) : [];
      if (ids.some((id) => !p.members.some((x) => x.id === id))) throw new HttpError(400, 'Unknown member in order.');
      ids.forEach((id, i) => (p.members.find((x) => x.id === id)!.escalation_order = i));
      return json(sortedMembers(p));
    },
  ],
  [
    'POST',
    /^\/api\/households\/(\d+)\/consent$/,
    (m, body) => {
      const p = household(+m[1]!);
      if (body.confirm_explained !== true) throw invalid('confirm_explained', 'Please confirm you explained StillHot.');
      if (typeof body.parent_name !== 'string' || !body.parent_name) throw invalid('parent_name', 'Name is required.');
      if (!['in_person', 'phone', 'video'].includes(String(body.method))) throw invalid('method', 'Unknown method.');
      const notes = (body.notes as string | null | undefined) ?? null;
      p.consent = p.consent
        ? { ...p.consent, parent_name: body.parent_name, method: String(body.method), notes }
        : { id: load().nextId.consent++, household_id: p.household.id, parent_name: body.parent_name, method: String(body.method), consented_at: new Date().toISOString(), notes };
      p.household.consent_recorded = true;
      syncHousehold(p);
      addEvent(p, 'consent_recorded', DATA.templates[String(p.household.id)]?.consent_recorded ?? 'Consent recorded at {at}.');
      emit(p.household.id, 'event');
      return json(p.consent, 201);
    },
  ],
];

/** A `fetch` for openapi-fetch: answers the API from the recording, entirely in the browser. */
export async function demoFetch(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const text = request.method === 'GET' || request.method === 'HEAD' ? '' : await request.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    return json({ detail: 'Invalid JSON.' }, 400);
  }
  try {
    if (request.method === 'POST' && url.pathname === '/api/auth/login') {
      const ok = String(body.email ?? '').trim().toLowerCase() === DEMO_EMAIL && body.password === DEMO_PASSWORD;
      if (!ok) throw new HttpError(401, "That email and password don't match.");
      return json({ access_token: DEMO_TOKEN, token_type: 'bearer' });
    }
    if (request.headers.get('Authorization') !== `Bearer ${DEMO_TOKEN}`) throw new HttpError(401, 'Please sign in.');
    for (const [method, re, handler] of routes) {
      const m = url.pathname.match(re);
      if (m && method === request.method) return handler(m, body, url);
    }
    throw new HttpError(404, 'Not Found');
  } catch (err) {
    if (err instanceof HttpError) return json({ detail: err.detail }, err.status);
    throw err;
  }
}
