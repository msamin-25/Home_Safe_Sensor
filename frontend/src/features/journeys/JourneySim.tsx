/**
 * Embedded live simulator snippet for the journey storyboard: replays a slice
 * of a golden vector through the TS detector (fictional trace, simulated).
 */
import { useEffect, useMemo, useState } from 'react';
import { Badge, Button, Icon, SimulatedBadge } from '@/components/ui';
import { runTrace, type DetectorOutput } from '@/detection/detector';
import { loadVector, storyStartMinutes, type Vector } from '@/detection/vectors';
import { notifyText } from '@/lib/copy';
import { simClock } from '@/lib/format';
import { STATE_INFO } from '@/lib/states';
import { TempChart } from '../simulator/components/TempChart';
import type { HistoryPoint } from '../simulator/engine/store';
import type { SimClip } from './data';

const STEP_MS = 110;

export function JourneySim({ clip, parent = 'Dad' }: { clip: SimClip; parent?: string }) {
  const [vector, setVector] = useState<Vector | null>(null);
  const [idx, setIdx] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    let alive = true;
    void loadVector(clip.scenario).then((v) => alive && setVector(v));
    return () => {
      alive = false;
    };
  }, [clip.scenario]);

  const trace = useMemo(() => (vector ? runTrace(vector.samples, vector.config).outputs : []), [vector]);
  const fromIdx = useMemo(() => Math.max(0, trace.findIndex((o) => o.t >= clip.from)), [trace, clip.from]);
  const toIdx = useMemo(() => {
    const i = trace.findIndex((o) => o.t > clip.to);
    return i === -1 ? trace.length - 1 : i - 1;
  }, [trace, clip.to]);
  const cur = idx ?? toIdx;

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setIdx((i) => {
        const next = (i ?? fromIdx) + 1;
        if (next >= toIdx) {
          setPlaying(false);
          return toIdx;
        }
        return next;
      });
    }, STEP_MS);
    return () => clearInterval(id);
  }, [playing, fromIdx, toIdx]);

  if (!vector || !trace.length) return <div className="h-48 animate-pulse rounded-lg bg-surface-3" role="status" aria-label="Loading simulation" />;

  const windowStart = Math.max(0, fromIdx - 30);
  const history: HistoryPoint[] = trace.slice(windowStart, cur + 1).map((o: DetectorOutput, k) => {
    const s = vector.samples[windowStart + k];
    return {
      t: o.t,
      surface: s.surface_c,
      ambient: s.ambient_c,
      threshold: s.ambient_c === null ? null : s.ambient_c + 25,
      presence: s.presence || s.button ? 1 : 0,
      state: o.state,
    };
  });
  const out = trace[cur];
  const info = STATE_INFO[out.state];
  const heatingT = trace.find((o) => o.state === 'HEATING')?.t ?? null;
  let message: { title: string; body: string } | null = null;
  for (const o of trace.slice(0, cur + 1)) {
    for (const a of o.actions) {
      const step = { notify_primary: 'primary', notify_all: 'all', notify_sms: 'sms', notify_resolved: 'resolved', notify_fault: 'fault' }[a.type];
      if (step) message = notifyText(step, parent, { hotS: heatingT === null ? null : o.t - heatingT, absentS: o.absent_s, by: a.by as string | undefined });
    }
  }
  const start = storyStartMinutes(clip.scenario);

  return (
    <div className="rounded-lg border-2 border-border bg-surface p-4" data-testid="journey-sim">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <SimulatedBadge label="Live simulation" />
        <span className="text-[0.9rem] text-muted">{vector.title}</span>
        <span className="ml-auto font-bold tabular">{simClock(out.t, start)}</span>
      </div>
      <TempChart history={history} height={130} compact />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Badge tone={info.tone} icon={info.icon}>
          {info.label}
        </Badge>
        <Button size="sm" variant="secondary" icon={playing ? 'pause' : 'play'} onClick={() => (playing ? setPlaying(false) : (setIdx(fromIdx), setPlaying(true)))} className="ml-auto">
          {playing ? 'Pause' : 'Play this moment'}
        </Button>
      </div>
      {message ? (
        <div className="mt-3 rounded-md border border-border bg-surface-2 p-3" aria-live="polite">
          <p className="flex items-center gap-1.5 text-[0.8rem] font-bold text-muted">
            <Icon name="phone" size={14} /> Family phone
          </p>
          <p className="font-bold">{message.title}</p>
          <p className="text-[0.95rem]">{message.body}</p>
        </div>
      ) : null}
    </div>
  );
}
