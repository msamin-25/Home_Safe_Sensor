/**
 * StillHot detection state machine — TypeScript port.
 *
 * Mirrors shared/detection/stillhot_detect.py formula-for-formula (same order
 * of evaluation, same plain-loop regression) so it produces bit-identical
 * results. It MUST pass every golden vector in shared/vectors (CI parity job).
 * Do not change behaviour here without changing the Python reference first.
 *
 * All thresholds are starting estimates. StillHot is a reminder, not a
 * certified safety device.
 */

export const VERSION = '1.0.0';

export const STATES = [
  'IDLE',
  'HEATING',
  'COOKING_ATTENDED',
  'UNATTENDED_HOT',
  'LOCAL_ALERT',
  'FAMILY_ALERT',
  'ACKNOWLEDGED',
  'COOLING',
  'SENSOR_FAULT',
  'OFFLINE',
] as const;
export type State = (typeof STATES)[number];

const CALM_STATES: readonly State[] = ['IDLE', 'HEATING', 'COOKING_ATTENDED', 'COOLING'];
const ALERT_STATES: readonly State[] = ['LOCAL_ALERT', 'FAMILY_ALERT'];
const EPISODE_STATES: readonly State[] = ['LOCAL_ALERT', 'FAMILY_ALERT', 'ACKNOWLEDGED'];
const WATCH_STATES: readonly State[] = ['UNATTENDED_HOT', 'LOCAL_ALERT', 'FAMILY_ALERT', 'ACKNOWLEDGED'];

export const COMMANDS = ['acknowledge', 'calling', 'false_alarm'] as const;
export type Command = (typeof COMMANDS)[number];

export interface DetectorConfig {
  SAMPLE_PERIOD_S: number;
  HOT_DELTA_C: number;
  HOT_ABS_C: number;
  HOT_EXIT_DELTA_C: number;
  HOT_EXIT_ABS_C: number;
  HEAT_CONFIRM_S: number;
  COOLING_WINDOW_S: number;
  COOLING_MIN_SPAN_S: number;
  COOLING_ENTER_SLOPE_C_PER_MIN: number;
  COOLING_EXIT_SLOPE_C_PER_MIN: number;
  COOLING_MIN_DROP_C: number;
  PRESENCE_CONFIRM_WINDOW_S: number;
  PRESENCE_HOLD_S: number;
  T_ABSENT_S: number;
  HIGH_HEAT_C: number;
  HIGH_HEAT_ABSENT_S: number;
  LOCAL_GRACE_S: number;
  ALL_RECIPIENTS_S: number;
  SMS_FALLBACK_S: number;
  SMS_FALLBACK_ENABLED: boolean;
  ACK_REARM_S: number;
  FALSE_ALARM_REARM_S: number;
  FAULT_CONFIRM_S: number;
  FAULT_RECOVER_S: number;
  SURFACE_MIN_C: number;
  SURFACE_MAX_C: number;
  AMBIENT_MIN_C: number;
  AMBIENT_MAX_C: number;
  OFFLINE_AFTER_S: number;
}

export const DEFAULTS: Readonly<DetectorConfig> = Object.freeze({
  SAMPLE_PERIOD_S: 10,
  HOT_DELTA_C: 25.0,
  HOT_ABS_C: 55.0,
  HOT_EXIT_DELTA_C: 18.0,
  HOT_EXIT_ABS_C: 48.0,
  HEAT_CONFIRM_S: 30,
  COOLING_WINDOW_S: 120,
  COOLING_MIN_SPAN_S: 60,
  COOLING_ENTER_SLOPE_C_PER_MIN: -1.0,
  COOLING_EXIT_SLOPE_C_PER_MIN: -0.3,
  COOLING_MIN_DROP_C: 3.0,
  PRESENCE_CONFIRM_WINDOW_S: 30,
  PRESENCE_HOLD_S: 90,
  T_ABSENT_S: 300,
  HIGH_HEAT_C: 230.0,
  HIGH_HEAT_ABSENT_S: 120,
  LOCAL_GRACE_S: 180,
  ALL_RECIPIENTS_S: 300,
  SMS_FALLBACK_S: 480,
  SMS_FALLBACK_ENABLED: false,
  ACK_REARM_S: 900,
  FALSE_ALARM_REARM_S: 1800,
  FAULT_CONFIRM_S: 30,
  FAULT_RECOVER_S: 30,
  SURFACE_MIN_C: -40.0,
  SURFACE_MAX_C: 380.0,
  AMBIENT_MIN_C: -40.0,
  AMBIENT_MAX_C: 125.0,
  OFFLINE_AFTER_S: 60,
});

export function makeConfig(overrides?: Partial<Record<string, unknown>>): DetectorConfig {
  const cfg: DetectorConfig = { ...DEFAULTS };
  if (overrides) {
    for (const key of Object.keys(overrides)) {
      if (!(key in DEFAULTS)) throw new Error(`unknown config key: ${key}`);
      (cfg as unknown as Record<string, unknown>)[key] = overrides[key];
    }
  }
  return cfg;
}

export interface Sample {
  t: number;
  surface_c: number | null;
  ambient_c: number | null;
  presence?: boolean;
  button?: boolean;
  link_up?: boolean | null;
  command?: string | null;
}

/** Events and actions are plain records so they compare 1:1 with the Python dicts. */
export type DetectorEvent = { t: number; type: string } & Record<string, unknown>;
export type DetectorAction = { t: number; type: string } & Record<string, unknown>;

export interface NextStep {
  type: string;
  in_s: number;
}

export interface DetectorOutput {
  t: number;
  state: State;
  inner: State;
  hot: boolean;
  cooling: boolean;
  slope: number | null;
  absent_s: number;
  events: DetectorEvent[];
  actions: DetectorAction[];
  next_step: NextStep | null;
}

function validNumber(x: unknown, lo: number, hi: number): x is number {
  if (x === null || x === undefined) return false;
  if (typeof x !== 'number') return false;
  if (x !== x) return false; // NaN
  return lo <= x && x <= hi;
}

/** Least-squares slope in °C/min. Plain loops: identical float ops to Python. */
export function regressionSlopePerMin(history: ReadonlyArray<readonly [number, number]>): number | null {
  const n = history.length;
  if (n < 2) return null;
  let st = 0.0;
  let sv = 0.0;
  for (let i = 0; i < n; i++) {
    st += history[i][0];
    sv += history[i][1];
  }
  const mt = st / n;
  const mv = sv / n;
  let num = 0.0;
  let den = 0.0;
  for (let i = 0; i < n; i++) {
    const dt = history[i][0] - mt;
    num += dt * (history[i][1] - mv);
    den += dt * dt;
  }
  if (den === 0.0) return null;
  return (num / den) * 60.0;
}

export class Detector {
  readonly cfg: DetectorConfig;
  inner: State = 'IDLE';
  reported: State | null = null;
  firstT: number | null = null;
  t: number | null = null;
  history: Array<[number, number]> = [];
  hot = false;
  cooling = false;
  slope: number | null = null;
  heatSince: number | null = null;
  highHeatSeen = false;
  lastPresence: number | null = null;
  lastRawT: number | null = null;
  pendingBlipT: number | null = null;
  alertStart: number | null = null;
  notifiedPrimary = false;
  notifiedAll = false;
  notifiedSms = false;
  familyNotified = false;
  beeping = false;
  ackT: number | null = null;
  ackKind: string | null = null;
  fault = false;
  invalidSince: number | null = null;
  validSince: number | null = null;
  linkDownSince: number | null = null;
  offline = false;
  queue: DetectorAction[] = [];

  constructor(config?: Partial<DetectorConfig>) {
    this.cfg = makeConfig(config);
  }

  // ------------------------------------------------------------- helpers
  private absentS(t: number): number {
    const ref = this.lastPresence ?? (this.firstT as number);
    return t - ref;
  }

  private reportedState(): State {
    if (this.fault) return 'SENSOR_FAULT';
    if (this.offline && CALM_STATES.includes(this.inner)) return 'OFFLINE';
    return this.inner;
  }

  private emitFamily(actions: DetectorAction[], action: DetectorAction, linkUp: boolean): void {
    if (!linkUp) {
      action.queued = true;
      this.queue.push(action);
    }
    actions.push(action);
  }

  private startAlert(t: number, actions: DetectorAction[]): void {
    this.inner = 'LOCAL_ALERT';
    this.alertStart = t;
    this.notifiedPrimary = false;
    this.notifiedAll = false;
    this.notifiedSms = false;
    this.ackT = null;
    this.ackKind = null;
    if (!this.beeping) {
      this.beeping = true;
      actions.push({ t, type: 'local_alert_start' });
    }
  }

  private endEpisode(t: number, by: string, events: DetectorEvent[], actions: DetectorAction[], linkUp: boolean): void {
    events.push({ t, type: 'alert_resolved', by });
    if (this.beeping) {
      this.beeping = false;
      actions.push({ t, type: 'local_alert_stop' });
    }
    if (this.familyNotified) {
      this.emitFamily(actions, { t, type: 'notify_resolved', by }, linkUp);
    }
    this.clearEpisode();
  }

  private clearEpisode(): void {
    this.alertStart = null;
    this.notifiedPrimary = false;
    this.notifiedAll = false;
    this.notifiedSms = false;
    this.familyNotified = false;
    this.ackT = null;
    this.ackKind = null;
  }

  private escalate(t: number, actions: DetectorAction[], linkUp: boolean): void {
    if (!ALERT_STATES.includes(this.inner) || this.alertStart === null) return;
    const cfg = this.cfg;
    const elapsed = t - this.alertStart;
    if (elapsed >= cfg.LOCAL_GRACE_S && !this.notifiedPrimary) {
      this.notifiedPrimary = true;
      this.familyNotified = true;
      this.inner = 'FAMILY_ALERT';
      this.emitFamily(actions, { t, type: 'notify_primary' }, linkUp);
    }
    if (elapsed >= cfg.ALL_RECIPIENTS_S && !this.notifiedAll) {
      this.notifiedAll = true;
      this.familyNotified = true;
      this.inner = 'FAMILY_ALERT';
      this.emitFamily(actions, { t, type: 'notify_all' }, linkUp);
    }
    if (cfg.SMS_FALLBACK_ENABLED && elapsed >= cfg.SMS_FALLBACK_S && !this.notifiedSms) {
      this.notifiedSms = true;
      this.familyNotified = true;
      this.inner = 'FAMILY_ALERT';
      this.emitFamily(actions, { t, type: 'notify_sms' }, linkUp);
    }
  }

  private nextStep(t: number): NextStep | null {
    const cfg = this.cfg;
    if (this.fault) return null;
    if (this.inner === 'UNATTENDED_HOT') {
      let limit = cfg.T_ABSENT_S;
      if (this.history.length && this.history[this.history.length - 1][1] >= cfg.HIGH_HEAT_C) {
        limit = cfg.HIGH_HEAT_ABSENT_S;
      }
      return { type: 'local_alert_start', in_s: Math.max(0, limit - this.absentS(t)) };
    }
    if (ALERT_STATES.includes(this.inner) && this.alertStart !== null) {
      const elapsed = t - this.alertStart;
      if (!this.notifiedPrimary) return { type: 'notify_primary', in_s: cfg.LOCAL_GRACE_S - elapsed };
      if (!this.notifiedAll) return { type: 'notify_all', in_s: cfg.ALL_RECIPIENTS_S - elapsed };
      if (cfg.SMS_FALLBACK_ENABLED && !this.notifiedSms) {
        return { type: 'notify_sms', in_s: cfg.SMS_FALLBACK_S - elapsed };
      }
      return null;
    }
    if (this.inner === 'ACKNOWLEDGED' && this.ackT !== null) {
      const rearm = this.ackKind === 'false_alarm' ? cfg.FALSE_ALARM_REARM_S : cfg.ACK_REARM_S;
      return { type: 'rearm', in_s: Math.max(0, rearm - (t - this.ackT)) };
    }
    return null;
  }

  // ------------------------------------------------------------ commands
  private applyCommand(t: number, kind: string, events: DetectorEvent[], actions: DetectorAction[]): void {
    if (!(COMMANDS as readonly string[]).includes(kind)) {
      events.push({ t, type: 'command_rejected', kind: String(kind) });
      return;
    }
    if (this.fault || !ALERT_STATES.includes(this.inner)) {
      events.push({ t, type: 'command_ignored', kind });
      return;
    }
    this.inner = 'ACKNOWLEDGED';
    this.ackT = t;
    this.ackKind = kind;
    events.push({ t, type: 'acknowledged', kind });
    if (kind === 'false_alarm' && this.beeping) {
      this.beeping = false;
      actions.push({ t, type: 'local_alert_stop' });
    }
  }

  // ------------------------------------------------------------ presence
  private trackPresence(t: number, presence: boolean, button: boolean, events: DetectorEvent[]): string | null {
    const window = this.cfg.PRESENCE_CONFIRM_WINDOW_S;
    if (this.pendingBlipT !== null && t - this.pendingBlipT > window) {
      if (WATCH_STATES.includes(this.inner) && !this.fault) {
        events.push({ t, type: 'presence_ignored', blip_t: this.pendingBlipT });
      }
      this.pendingBlipT = null;
    }
    let confirmed = false;
    let via: string | null = null;
    if (presence) {
      if (this.lastRawT !== null && t - this.lastRawT <= window) {
        confirmed = true;
        via = 'presence';
      }
      this.lastRawT = t;
      if (!confirmed && this.pendingBlipT === null) this.pendingBlipT = t;
    }
    if (button) {
      confirmed = true;
      via = 'button';
    }
    if (confirmed) {
      this.lastPresence = t;
      this.pendingBlipT = null;
    }
    return via;
  }

  // ---------------------------------------------------------------- step
  step(sample: Sample): DetectorOutput {
    const cfg = this.cfg;
    const t = sample.t;
    if (this.firstT === null) this.firstT = t;
    this.t = t;
    const events: DetectorEvent[] = [];
    const actions: DetectorAction[] = [];
    const prevReported = this.reported;

    // 1. Commands from family members.
    if (sample.command !== undefined && sample.command !== null) {
      this.applyCommand(t, sample.command, events, actions);
    }

    // 2. Network link.
    const linkUp = sample.link_up ?? true;
    if (linkUp) {
      this.linkDownSince = null;
      if (this.offline) {
        this.offline = false;
        events.push({ t, type: 'link_restored' });
      }
      if (this.queue.length) {
        actions.push({ t, type: 'deliver_queued', count: this.queue.length });
        this.queue = [];
      }
    } else {
      if (this.linkDownSince === null) this.linkDownSince = t;
      if (!this.offline && t - this.linkDownSince >= cfg.OFFLINE_AFTER_S) {
        this.offline = true;
        events.push({ t, type: 'link_lost' });
      }
    }

    // 3. Presence.
    const via = this.trackPresence(t, !!sample.presence, !!sample.button, events);

    // 4. Sensor validity.
    const surface = sample.surface_c;
    const ambient = sample.ambient_c;
    const valid =
      validNumber(surface, cfg.SURFACE_MIN_C, cfg.SURFACE_MAX_C) &&
      validNumber(ambient, cfg.AMBIENT_MIN_C, cfg.AMBIENT_MAX_C);

    let evaluate = true;
    if (!valid) {
      this.validSince = null;
      if (this.invalidSince === null) this.invalidSince = t;
      if (!this.fault && t - this.invalidSince >= cfg.FAULT_CONFIRM_S) {
        const urgent = EPISODE_STATES.includes(this.inner);
        this.fault = true;
        events.push({ t, type: 'sensor_fault' });
        if (this.beeping) {
          this.beeping = false;
          actions.push({ t, type: 'local_alert_stop' });
        }
        this.emitFamily(actions, { t, type: 'notify_fault', urgent }, linkUp);
        this.clearEpisode();
        this.inner = 'IDLE';
        this.history = [];
        this.hot = false;
        this.cooling = false;
        this.slope = null;
        this.heatSince = null;
        this.highHeatSeen = false;
      }
      evaluate = false;
    } else {
      this.invalidSince = null;
      if (this.fault) {
        if (this.validSince === null) this.validSince = t;
        if (t - this.validSince >= cfg.FAULT_RECOVER_S) {
          this.fault = false;
          this.validSince = null;
          events.push({ t, type: 'sensor_recovered' });
        } else {
          evaluate = false;
        }
      }
    }

    if (evaluate) {
      this.evaluate(t, surface as number, ambient as number, via, events, actions, linkUp);
    } else if (!this.fault) {
      this.escalate(t, actions, linkUp);
    }

    const reported = this.reportedState();
    if (reported !== prevReported) {
      this.reported = reported;
      events.unshift({ t, type: 'state_changed', from: prevReported, to: reported });
    }

    return {
      t,
      state: reported,
      inner: this.inner,
      hot: this.hot,
      cooling: this.cooling,
      slope: this.slope,
      absent_s: this.absentS(t),
      events,
      actions,
      next_step: this.nextStep(t),
    };
  }

  // ------------------------------------------------------------ evaluate
  private evaluate(
    t: number,
    surface: number,
    ambient: number,
    via: string | null,
    events: DetectorEvent[],
    actions: DetectorAction[],
    linkUp: boolean,
  ): void {
    const cfg = this.cfg;
    this.history.push([t, surface]);
    const cutoff = t - cfg.COOLING_WINDOW_S;
    while (this.history.length && this.history[0][0] < cutoff) this.history.shift();

    const delta = surface - ambient;
    if (this.hot) {
      this.hot = !(delta < cfg.HOT_EXIT_DELTA_C && surface < cfg.HOT_EXIT_ABS_C);
    } else {
      this.hot = delta >= cfg.HOT_DELTA_C || surface >= cfg.HOT_ABS_C;
    }

    let slope: number | null = null;
    if (this.history[this.history.length - 1][0] - this.history[0][0] >= cfg.COOLING_MIN_SPAN_S) {
      slope = regressionSlopePerMin(this.history);
    }
    this.slope = slope;
    let peak = this.history[0][1];
    for (let i = 0; i < this.history.length; i++) {
      if (this.history[i][1] > peak) peak = this.history[i][1];
    }
    const drop = peak - surface;
    if (this.cooling) {
      this.cooling = slope !== null && slope <= cfg.COOLING_EXIT_SLOPE_C_PER_MIN;
    } else {
      this.cooling = slope !== null && slope <= cfg.COOLING_ENTER_SLOPE_C_PER_MIN && drop >= cfg.COOLING_MIN_DROP_C;
    }

    if (!this.hot) {
      if (EPISODE_STATES.includes(this.inner)) this.endEpisode(t, 'cooling', events, actions, linkUp);
      this.inner = 'IDLE';
      this.heatSince = null;
      this.highHeatSeen = false;
      return;
    }

    if (surface >= cfg.HIGH_HEAT_C && !this.highHeatSeen) {
      this.highHeatSeen = true;
      events.push({ t, type: 'high_heat' });
    }

    if (this.inner === 'IDLE') {
      this.inner = 'HEATING';
      this.heatSince = t;
    }

    if (this.inner === 'HEATING') {
      if (t - (this.heatSince as number) < cfg.HEAT_CONFIRM_S) return;
      if (this.cooling) {
        this.inner = 'COOLING';
        return;
      }
      this.hotEval(t, surface, via, events, actions, linkUp);
      return;
    }

    if (this.cooling) {
      if (EPISODE_STATES.includes(this.inner)) this.endEpisode(t, 'cooling', events, actions, linkUp);
      this.inner = 'COOLING';
      return;
    }

    if (this.inner === 'ACKNOWLEDGED') {
      if (via !== null) {
        this.endEpisode(t, via, events, actions, linkUp);
        this.inner = 'COOKING_ATTENDED';
        return;
      }
      const rearm = this.ackKind === 'false_alarm' ? cfg.FALSE_ALARM_REARM_S : cfg.ACK_REARM_S;
      if (t - (this.ackT as number) >= rearm) {
        events.push({ t, type: 'rearmed' });
        const family = this.familyNotified;
        this.startAlert(t, actions);
        this.familyNotified = family;
      }
      return;
    }

    this.hotEval(t, surface, via, events, actions, linkUp);
  }

  private hotEval(
    t: number,
    surface: number,
    via: string | null,
    events: DetectorEvent[],
    actions: DetectorAction[],
    linkUp: boolean,
  ): void {
    const cfg = this.cfg;
    const absent = this.absentS(t);
    const limit = surface >= cfg.HIGH_HEAT_C ? cfg.HIGH_HEAT_ABSENT_S : cfg.T_ABSENT_S;

    if (ALERT_STATES.includes(this.inner)) {
      if (via !== null) {
        this.endEpisode(t, via, events, actions, linkUp);
        this.inner = 'COOKING_ATTENDED';
      } else {
        this.escalate(t, actions, linkUp);
      }
      return;
    }

    if (absent < cfg.PRESENCE_HOLD_S) {
      this.inner = 'COOKING_ATTENDED';
    } else if (absent < limit) {
      this.inner = 'UNATTENDED_HOT';
    } else {
      this.startAlert(t, actions);
      this.escalate(t, actions, linkUp);
    }
  }
}

export interface TraceResult {
  outputs: DetectorOutput[];
  states: Array<[number, State]>;
  actions: DetectorAction[];
  events: DetectorEvent[];
}

/** Run a whole trace; mirrors run_trace() in the Python reference. */
export function runTrace(samples: Sample[], config?: Partial<DetectorConfig>): TraceResult {
  const det = new Detector(config);
  const outputs: DetectorOutput[] = [];
  const states: Array<[number, State]> = [];
  const actions: DetectorAction[] = [];
  const events: DetectorEvent[] = [];
  for (const sample of samples) {
    const out = det.step(sample);
    outputs.push(out);
    for (const ev of out.events) {
      if (ev.type === 'state_changed') states.push([ev.t, ev.to as State]);
      else events.push(ev);
    }
    for (const a of out.actions) actions.push(a);
  }
  return { outputs, states, actions, events };
}
