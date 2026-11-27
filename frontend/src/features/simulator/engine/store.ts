/**
 * Kitchen Simulator engine (Zustand). SIMULATED device, labelled in the UI.
 *
 * Two engines behind one state shape:
 *  - local:  the TS detector port runs in the browser (works fully offline);
 *  - remote: the browser's kitchen model is the virtual sensor; samples go to
 *            the backend simulator, which runs the shared Python detector and
 *            the real escalation/notification pipeline. Notifications for the
 *            fictional family phone arrive over the household WebSocket.
 */
import { create } from 'zustand';
import { Detector, type Command, type DetectorAction, type DetectorOutput, type Sample, type State } from '@/detection/detector';
import { loadVector, type StoryBeat, type Vector } from '@/detection/vectors';
import { API_URL, resetHealthCache } from '@/lib/api';
import { notifyText } from '@/lib/copy';
import { STATE_INFO } from '@/lib/states';
import { connectHouseholdFeed, type FeedMessage } from '@/lib/ws';
import { DEFAULT_WORLD, PIR_HIT, ROOM_C, initialThermal, makeRng, sensorReading, stepThermal, worldAt, type Thermal, type World } from './kitchen';

export const SAMPLE_S = 10;
export const HISTORY_LIMIT = 240; // 40 minutes of samples
export const PARENT = 'Dad';

export interface HistoryPoint {
  t: number;
  surface: number | null;
  ambient: number | null;
  threshold: number | null;
  presence: number;
  state: State;
}

export type NoteKind = 'push' | 'sms' | 'resolved' | 'info' | 'fault';

export interface PhoneNote {
  id: string;
  t: number;
  kind: NoteKind;
  title: string;
  body: string;
  actionable: boolean;
  alertId?: number | null;
  response?: Command | null;
  late?: boolean;
  closed?: boolean;
}

export interface RemoteSession {
  token: string;
  household_id: number;
  device_id: number;
}

export interface SimState {
  engine: 'local' | 'remote';
  remoteStatus: 'off' | 'connecting' | 'live' | 'error';
  remoteNote: string | null;
  session: RemoteSession | null;
  mode: 'free' | 'story';
  storyId: string | null;
  story: Vector | null;
  storyIndex: number;
  beat: StoryBeat | null;
  storyDone: boolean;
  running: boolean;
  speed: number;
  simT: number;
  nextSampleT: number;
  world: World;
  thermal: Thermal;
  history: HistoryPoint[];
  last: DetectorOutput | null;
  transition: { from: State | null; to: State; at: number } | null;
  phone: PhoneNote[];
  held: PhoneNote[];
  chime: boolean;
  hotSinceT: number | null;
  pendingCommand: Command | null;
  pendingButton: boolean;
  pendingPet: boolean;
  sensorView: boolean;
  announce: string;

  tick: (realDtMs: number) => void;
  step: () => void;
  setRunning: (v: boolean) => void;
  setSpeed: (v: number) => void;
  reset: () => void;
  setWorld: (patch: Partial<World>) => void;
  setBurner: (i: number, level: number) => void;
  togglePot: (i: number) => void;
  pressButton: () => void;
  sendPet: () => void;
  setSensorView: (v: boolean) => void;
  loadScenario: (id: string | null) => Promise<void>;
  respond: (noteId: string, kind: Command) => Promise<void>;
  connectRemote: () => Promise<boolean>;
  disconnectRemote: (note?: string) => void;
}

// Non-reactive engine internals.
let detector = new Detector();
let rng = makeRng(42);
let thermalT = 0;
let noteSeq = 0;
let remoteQueue: Sample[] = [];
let inflight = false;
let closeFeed: (() => void) | null = null;

const nid = () => `n${++noteSeq}`;

function freshWorld(stove?: World['stove']): World {
  return { ...DEFAULT_WORLD, burners: [...DEFAULT_WORLD.burners], pots: [...DEFAULT_WORLD.pots], stove: stove ?? DEFAULT_WORLD.stove };
}

export const useSim = create<SimState>()((set, get) => {
  // ------------------------------------------------------------ samples
  function makeSample(t: number): Sample | null {
    const st = get();
    if (st.mode === 'story' && st.story) {
      const raw = st.story.samples[st.storyIndex];
      if (!raw) return null;
      const sample: Sample = { ...raw };
      if (st.engine === 'local' && st.pendingCommand && !sample.command) sample.command = st.pendingCommand;
      if (st.pendingButton) sample.button = true;
      const world = worldAt(st.story.world as Array<Partial<World> & { t: number }>, raw.t, freshWorld(st.story.stove));
      const beat = [...st.story.story].reverse().find((b) => b.t <= raw.t) ?? null;
      set({ storyIndex: st.storyIndex + 1, world, beat, pendingCommand: null, pendingButton: false });
      if (beat && beat !== st.beat) set({ announce: beat.text });
      return sample;
    }
    const thermal = stepThermal(st.world, st.thermal, t - thermalT, ROOM_C);
    thermalT = t;
    const view = sensorReading(st.world, thermal, rng);
    const presence = rng() < PIR_HIT[st.world.person] || st.pendingPet;
    const sample: Sample = {
      t,
      surface_c: view.surface,
      ambient_c: view.ambient,
      presence,
      button: st.pendingButton,
      link_up: st.world.wifi,
    };
    if (st.engine === 'local' && st.pendingCommand) sample.command = st.pendingCommand;
    set({ thermal, pendingCommand: st.engine === 'local' ? null : st.pendingCommand, pendingButton: false, pendingPet: false });
    return sample;
  }

  // ------------------------------------------------------------ outputs
  function noteFromAction(a: DetectorAction, out: DetectorOutput): PhoneNote | null {
    const hotS = get().hotSinceT === null ? null : out.t - (get().hotSinceT as number);
    const opts = { hotS, absentS: out.absent_s, by: a.by as string | undefined };
    const base = { id: nid(), t: out.t, late: false };
    switch (a.type) {
      case 'notify_primary':
        return { ...base, kind: 'push', ...notifyText('primary', PARENT, opts), actionable: true };
      case 'notify_all':
        return { ...base, kind: 'info', ...notifyText('all', PARENT, opts), body: `${notifyText('all', PARENT, opts).body} (Also sent to Omar and Lena.)`, actionable: true };
      case 'notify_sms':
        return { ...base, kind: 'sms', ...notifyText('sms', PARENT, opts), actionable: false };
      case 'notify_resolved':
        return { ...base, kind: 'resolved', ...notifyText('resolved', PARENT, opts), actionable: false };
      case 'notify_fault':
        return { ...base, kind: 'fault', ...notifyText(a.urgent ? 'fault_urgent' : 'fault', PARENT), actionable: false };
      default:
        return null;
    }
  }

  function applyOutput(out: DetectorOutput, sample: Sample) {
    const st = get();
    let { phone, held, chime, hotSinceT, transition, announce } = st;
    phone = [...phone];
    held = [...held];
    const prev = st.last?.state ?? null;
    if (out.state !== prev) {
      transition = { from: prev, to: out.state, at: out.t };
      const info = STATE_INFO[out.state];
      if (st.mode === 'free' || !st.beat) announce = `${info.label}. ${info.description}`;
      if (out.state === 'HEATING' && hotSinceT === null) hotSinceT = out.t;
      if (out.state === 'IDLE') hotSinceT = null;
    }
    for (const a of out.actions) {
      if (a.type === 'local_alert_start') chime = true;
      else if (a.type === 'local_alert_stop') chime = false;
      else if (a.type === 'deliver_queued') {
        phone.push(...held.map((n) => ({ ...n, late: true, t: out.t })));
        held = [];
      } else if (st.engine === 'local') {
        const note = noteFromAction(a, out);
        if (!note) continue;
        if (a.type === 'notify_resolved') phone = phone.map((n) => (n.actionable ? { ...n, actionable: false, closed: true } : n));
        if (a.queued) held.push(note);
        else phone.push(note);
      }
    }
    const surface = typeof sample.surface_c === 'number' ? sample.surface_c : null;
    const ambient = typeof sample.ambient_c === 'number' ? sample.ambient_c : null;
    const point: HistoryPoint = {
      t: out.t,
      surface,
      ambient,
      threshold: ambient === null ? null : Math.round((ambient + detector.cfg.HOT_DELTA_C) * 10) / 10,
      presence: sample.presence || sample.button ? 1 : 0,
      state: out.state,
    };
    const history = [...st.history, point].slice(-HISTORY_LIMIT);
    set({ last: out, history, phone: phone.slice(-30), held, chime, hotSinceT, transition, announce });
  }

  // ------------------------------------------------------------ remote
  async function pump() {
    if (inflight) return;
    inflight = true;
    try {
      while (remoteQueue.length) {
        const session = get().session;
        if (!session) break;
        const sample = remoteQueue[0];
        const res = await fetch(`${API_URL}/api/sim/devices/${session.device_id}/samples`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` },
          body: JSON.stringify({ ...sample, button: !!sample.button, link_up: sample.link_up ?? true, presence: !!sample.presence }),
        });
        if (!res.ok) throw new Error(`backend ${res.status}`);
        const out = (await res.json()) as DetectorOutput;
        remoteQueue.shift();
        applyOutput(out, sample);
      }
    } catch {
      get().disconnectRemote('Lost the backend, so the simulator switched to the offline demo (running in your browser).');
    } finally {
      inflight = false;
    }
  }

  function onFeed(m: FeedMessage) {
    if (m.type !== 'notification' || m.member_name !== 'Amina') return;
    const step = String(m.step);
    const kind: NoteKind = step === 'sms' ? 'sms' : step === 'resolved' ? 'resolved' : step.startsWith('fault') ? 'fault' : step === 'primary' ? 'push' : 'info';
    const note: PhoneNote = {
      id: nid(),
      t: get().last?.t ?? 0,
      kind,
      title: String(m.title),
      body: String(m.body),
      actionable: Array.isArray(m.actions) && m.actions.length > 0,
      alertId: typeof m.alert_id === 'number' ? m.alert_id : null,
      late: String(m.body).includes('Delivered late'),
    };
    set((s) => {
      let phone = s.phone;
      if (kind === 'resolved') phone = phone.map((n) => (n.actionable ? { ...n, actionable: false, closed: true } : n));
      return { phone: [...phone, note].slice(-30) };
    });
  }

  function process(sample: Sample) {
    if (get().engine === 'remote') {
      remoteQueue.push(sample);
      void pump();
    } else {
      applyOutput(detector.step(sample), sample);
    }
  }

  function advanceTo(simT: number) {
    let next = get().nextSampleT;
    let guard = 0;
    while (simT >= next && guard < 40) {
      const sample = makeSample(next);
      if (!sample) {
        set({ running: false, storyDone: true, simT: next, nextSampleT: next, announce: 'Story finished. Replay it, or switch to Free play.' });
        return;
      }
      process(sample);
      next += SAMPLE_S;
      guard += 1;
    }
    set({ simT, nextSampleT: next });
  }

  function resetInternals(st: Pick<SimState, 'mode' | 'story'>) {
    detector = new Detector(st.mode === 'story' && st.story ? (st.story.config as never) : undefined);
    rng = makeRng(42);
    thermalT = 0;
    remoteQueue = [];
  }

  return {
    engine: 'local',
    remoteStatus: 'off',
    remoteNote: null,
    session: null,
    mode: 'free',
    storyId: null,
    story: null,
    storyIndex: 0,
    beat: null,
    storyDone: false,
    running: false,
    speed: 10,
    simT: 0,
    nextSampleT: 0,
    world: freshWorld(),
    thermal: initialThermal(),
    history: [],
    last: null,
    transition: null,
    phone: [],
    held: [],
    chime: false,
    hotSinceT: null,
    pendingCommand: null,
    pendingButton: false,
    pendingPet: false,
    sensorView: false,
    announce: '',

    tick(realDtMs) {
      const st = get();
      if (!st.running) return;
      if (st.engine === 'remote' && remoteQueue.length > 3) return; // backpressure
      const dt = Math.min(realDtMs, 250) / 1000; // ignore long tab-switch gaps
      advanceTo(st.simT + dt * st.speed);
    },
    step() {
      const st = get();
      advanceTo(st.nextSampleT);
    },
    setRunning(v) {
      if (v && get().storyDone) get().reset();
      set({ running: v });
    },
    setSpeed(v) {
      set({ speed: Math.max(1, Math.min(60, v)) });
    },
    reset() {
      const st = get();
      resetInternals(st);
      const session = st.session;
      if (st.engine === 'remote' && session) {
        void fetch(`${API_URL}/api/sim/devices/${session.device_id}/reset`, { method: 'POST', headers: { Authorization: `Bearer ${session.token}` } }).catch(() => undefined);
      }
      set({
        simT: 0,
        nextSampleT: 0,
        storyIndex: 0,
        beat: null,
        storyDone: false,
        world: freshWorld(st.story?.stove),
        thermal: initialThermal(),
        history: [],
        last: null,
        transition: null,
        phone: [],
        held: [],
        chime: false,
        hotSinceT: null,
        pendingCommand: null,
        pendingButton: false,
        pendingPet: false,
        announce: 'Simulation reset.',
      });
    },
    setWorld(patch) {
      if (get().mode === 'story') return;
      set((s) => ({ world: { ...s.world, ...patch } }));
    },
    setBurner(i, level) {
      if (get().mode === 'story') return;
      set((s) => {
        const burners = [...s.world.burners];
        burners[i] = Math.max(0, Math.min(10, Math.round(level)));
        return { world: { ...s.world, burners } };
      });
    },
    togglePot(i) {
      if (get().mode === 'story') return;
      set((s) => {
        const pots = [...s.world.pots];
        pots[i] = !pots[i];
        return { world: { ...s.world, pots } };
      });
    },
    pressButton() {
      set({ pendingButton: true, announce: "Pressed “I'm here” on the device." });
    },
    sendPet() {
      if (get().mode === 'story') return;
      set((s) => ({ pendingPet: true, world: { ...s.world, pet: true }, announce: 'The cat wanders past.' }));
      setTimeout(() => set((s) => ({ world: { ...s.world, pet: false } })), 1600);
    },
    setSensorView(v) {
      set({ sensorView: v });
    },
    async loadScenario(id) {
      if (!id) {
        set({ mode: 'free', storyId: null, story: null, running: false });
        get().reset();
        return;
      }
      const vector = await loadVector(id);
      set({ mode: 'story', storyId: id, story: vector, running: false });
      get().reset();
      set({ announce: `Story loaded: ${vector.title}. ${vector.summary} Press Play.` });
    },
    async respond(noteId, kind) {
      const st = get();
      const note = st.phone.find((n) => n.id === noteId);
      if (!note || !note.actionable) return;
      set({
        phone: st.phone.map((n) => (n.actionable ? { ...n, actionable: false, response: n.id === noteId ? kind : n.response } : n)),
        announce: kind === 'false_alarm' ? 'Marked as a false alarm. The chime stops; StillHot checks again later.' : 'Acknowledged. Escalation is paused; StillHot keeps watching.',
      });
      if (st.engine === 'remote' && st.session && note.alertId) {
        await fetch(`${API_URL}/api/alerts/${note.alertId}/acknowledge`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${st.session.token}` },
          body: JSON.stringify({ kind }),
        }).catch(() => undefined);
      } else {
        set({ pendingCommand: kind });
        if (!st.running) get().step(); // apply immediately when paused
      }
    },
    async connectRemote() {
      set({ remoteStatus: 'connecting', remoteNote: null });
      try {
        const res = await fetch(`${API_URL}/api/sim/sessions`, { method: 'POST' });
        if (!res.ok) throw new Error(String(res.status));
        const session = (await res.json()) as RemoteSession;
        closeFeed?.();
        closeFeed = connectHouseholdFeed(session.household_id, session.token, onFeed);
        set({ engine: 'remote', session, remoteStatus: 'live' });
        get().reset();
        set({ announce: 'Connected to the StillHot backend simulator.' });
        return true;
      } catch {
        resetHealthCache();
        set({ engine: 'local', remoteStatus: 'error', remoteNote: 'Backend not reachable. Running the offline demo in your browser.' });
        return false;
      }
    },
    disconnectRemote(note) {
      closeFeed?.();
      closeFeed = null;
      remoteQueue = [];
      set({ engine: 'local', session: null, remoteStatus: note ? 'error' : 'off', remoteNote: note ?? null, running: note ? get().running : false });
      get().reset();
    },
  };
});

/** Test helper: reset module internals between tests. */
export function __resetSimForTests() {
  detector = new Detector();
  rng = makeRng(42);
  thermalT = 0;
  remoteQueue = [];
  inflight = false;
  closeFeed?.();
  closeFeed = null;
}
