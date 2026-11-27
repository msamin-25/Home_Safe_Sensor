import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { __resetSimForTests, useSim } from './store';

const steps = (n: number) => {
  for (let i = 0; i < n; i++) useSim.getState().step();
};

beforeEach(() => {
  __resetSimForTests();
  useSim.setState({ engine: 'local', mode: 'free', story: null, storyId: null });
  useSim.getState().reset();
});

describe('simulator store — local engine', () => {
  it('free play: hot pan, Dad leaves → chime → Amina is told → she acknowledges', () => {
    const s = useSim.getState();
    s.setBurner(0, 6);
    steps(30); // 5 min of cooking with Dad present
    expect(useSim.getState().last?.state).toBe('COOKING_ATTENDED');
    s.setWorld({ person: 'out' });
    steps(32); // 5 min 20 s away
    expect(useSim.getState().chime).toBe(true);
    expect(useSim.getState().last?.state).toBe('LOCAL_ALERT');
    steps(18);
    const st = useSim.getState();
    expect(st.last?.state).toBe('FAMILY_ALERT');
    const note = st.phone.find((n) => n.actionable);
    expect(note?.title).toBe("Dad's stove is still hot");
    void st.respond(note!.id, 'calling');
    steps(1);
    expect(useSim.getState().last?.state).toBe('ACKNOWLEDGED');
    expect(useSim.getState().phone.every((n) => !n.actionable)).toBe(true);
  });

  it('a cooling stove never alerts, even with no one around', () => {
    const s = useSim.getState();
    s.setBurner(0, 6);
    steps(40);
    s.setBurner(0, 0);
    s.setWorld({ person: 'out' });
    steps(120);
    const st = useSim.getState();
    expect(st.phone).toHaveLength(0);
    expect(st.history.some((p) => p.state === 'COOLING')).toBe(true);
    expect(['COOLING', 'IDLE']).toContain(st.last?.state);
  });

  it('Wi-Fi loss holds family messages and delivers them late', () => {
    const s = useSim.getState();
    s.setBurner(0, 6);
    steps(30);
    s.setWorld({ person: 'out', wifi: false });
    steps(60);
    expect(useSim.getState().held.length).toBeGreaterThan(0);
    expect(useSim.getState().phone).toHaveLength(0);
    s.setWorld({ wifi: true });
    steps(1);
    const st = useSim.getState();
    expect(st.held).toHaveLength(0);
    expect(st.phone.every((n) => n.late)).toBe(true);
  });

  it('story mode replays a golden vector exactly', async () => {
    await useSim.getState().loadScenario('04-walked-away-and-left');
    const v = JSON.parse(readFileSync(join(__dirname, '../../../../../shared/vectors/04-walked-away-and-left.json'), 'utf8'));
    steps(v.samples.length + 1);
    const st = useSim.getState();
    expect(st.storyDone).toBe(true);
    const seq: string[] = [];
    for (const p of st.history) if (seq[seq.length - 1] !== p.state) seq.push(p.state);
    expect(seq).toEqual(v.expect.states.map((x: [number, string]) => x[1]));
    expect(st.phone.map((n) => n.kind)).toEqual(['push', 'info', 'sms', 'resolved']);
  });

  it('the cat is a single blip and the button counts as presence', () => {
    const s = useSim.getState();
    s.setWorld({ person: 'out' });
    s.sendPet();
    steps(1);
    expect(useSim.getState().history[0].presence).toBe(1);
    s.pressButton();
    steps(1);
    expect(useSim.getState().history[1].presence).toBe(1);
  });
});
