/**
 * /setup — onboarding wizard. Scan → name → mount → invite → test.
 * Target: under 5 minutes, zero tools. Works three ways:
 *  - signed in: claims into one of your households;
 *  - not signed in: a simulator sandbox household (nothing real is touched);
 *  - backend offline: a labelled preview where nothing is saved.
 */
import QRCode from 'qrcode';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Badge, Button, Callout, Card, Icon, PhoneFrame, SelectField, SimulatedBadge, TextField, cn } from '@/components/ui';
import { API_URL, backendAvailable, DEMO_MODE, useAuth } from '@/lib/api';
import { evaluateMount } from './mounting';
import { MountingGuide } from './MountingGuide';

type Mode = 'account' | 'sandbox' | 'preview';
interface Household {
  id: number;
  name: string;
  parent_label: string;
}
interface Invite {
  name: string;
  contact: string;
}

const STEPS = ['Find the code', 'Name it', 'Mount it', 'Invite family', 'Send a test'] as const;
const CODE_RE = /^[A-Z2-9]{4}-?[A-Z2-9]{4}$/i;

async function call<T>(path: string, token: string | null, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) },
  });
  const body = (await res.json().catch(() => ({}))) as { detail?: unknown };
  if (!res.ok) throw new Error(typeof body.detail === 'string' ? body.detail : 'Something went wrong. Please try again.');
  return body as T;
}

function Stepper({ step }: { step: number }) {
  const pct = (Math.min(step, STEPS.length - 1) / (STEPS.length - 1)) * 100;
  return (
    <div className="relative">
      <div className="absolute left-[10%] right-[10%] top-5 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-surface-3" aria-hidden>
        <div className="h-full rounded-full bg-primary transition-[width] duration-[var(--motion-slow)] ease-[var(--ease)]" style={{ width: `${pct}%` }} />
      </div>
      <ol className="relative grid grid-cols-5 gap-1" aria-label="Setup steps">
        {STEPS.map((s, i) => {
          const done = i < step;
          const now = i === step;
          return (
            <li key={s} aria-current={now ? 'step' : undefined} className="flex flex-col items-center gap-1.5 text-center">
              <span
                className={cn(
                  'inline-flex h-10 w-10 items-center justify-center rounded-full border-2 font-bold tabular transition-[background-color,border-color,color,box-shadow] duration-[var(--motion)]',
                  done ? 'border-primary bg-primary text-on-primary' : now ? 'border-primary bg-surface text-primary shadow-[var(--glow-primary)]' : 'border-border-strong bg-surface text-muted',
                )}
                aria-hidden
              >
                {done ? <Icon name="check" size={20} strokeWidth={3} /> : i + 1}
              </span>
              <span className={cn('text-[0.78rem] font-bold leading-tight sm:text-[0.9rem]', now ? 'text-primary' : done ? 'text-text' : 'text-muted')}>
                {s}
                {done ? <span className="sr-only"> (done)</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Uppercase, letters/digits only, dash after the first four: "abcd2345" → "ABCD-2345". */
function formatCode(raw: string): string {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

function StepShell({ title, intro, children, onBack, next }: { title: string; intro: ReactNode; children: ReactNode; onBack?: () => void; next: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), [title]);
  return (
    <Card key={title} className="page-enter mt-6">
      <h2 ref={ref} tabIndex={-1} className="text-[1.5rem] focus:outline-none">
        {title}
      </h2>
      <div className="mt-1 text-[1.05rem] text-muted">{intro}</div>
      <div className="mt-5">{children}</div>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
        {onBack ? (
          <Button variant="ghost" icon="chevronLeft" onClick={onBack}>
            Back
          </Button>
        ) : (
          <span />
        )}
        {next}
      </div>
    </Card>
  );
}

function CameraScan({ onCode }: { onCode: (code: string) => void }) {
  const [on, setOn] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const supported = typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices;
  useEffect(() => {
    if (!on || !video.current) return;
    let stream: MediaStream | null = null;
    let raf = 0;
    const Detector = (window as unknown as { BarcodeDetector: new (o: object) => { detect: (v: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector;
    const detector = new Detector({ formats: ['qr_code'] });
    void navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then((s) => {
      stream = s;
      if (!video.current) return;
      video.current.srcObject = s;
      void video.current.play();
      const loop = async () => {
        if (!video.current) return;
        const found = await detector.detect(video.current).catch(() => []);
        const m = found[0]?.rawValue.match(/c=([A-Z0-9-]+)/i);
        if (m) {
          onCode(m[1]);
          setOn(false);
          return;
        }
        raf = requestAnimationFrame(() => void loop());
      };
      void loop();
    });
    return () => {
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [on, onCode]);
  if (!supported) return null;
  return (
    <div>
      <Button variant="secondary" icon="qr" onClick={() => setOn((v) => !v)}>
        {on ? 'Stop camera' : 'Scan with camera'}
      </Button>
      {on ? <video ref={video} className="mt-3 w-full max-w-sm rounded-lg" muted playsInline aria-label="Camera preview for scanning the QR code" /> : null}
    </div>
  );
}

export default function SetupPage() {
  const accountToken = useAuth((s) => s.token);
  const startedAt = useRef(Date.now());
  const [mode, setMode] = useState<Mode | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [householdId, setHouseholdId] = useState<number | null>(null);
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sticker, setSticker] = useState<{ code: string; qr: string; serial: string } | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState("Dad's kitchen");
  const [deviceId, setDeviceId] = useState<number | null>(null);
  const [height, setHeight] = useState(48);
  const [tilt, setTilt] = useState(5);
  const [invites, setInvites] = useState<Invite[]>([{ name: 'Omar', contact: 'omar@example.com' }]);
  const [members, setMembers] = useState<string[]>([]);
  const [testSent, setTestSent] = useState<string[] | null>(null);

  useEffect(() => {
    void (async () => {
      const ok = await backendAvailable();
      if (!ok) return setMode('preview');
      if (accountToken) {
        try {
          const hs = await call<Household[]>('/api/households', accountToken);
          setHouseholds(hs);
          setHouseholdId(hs[0]?.id ?? null);
          setToken(accountToken);
          return setMode('account');
        } catch {
          /* token expired: fall through to sandbox */
        }
      }
      try {
        const s = await call<{ token: string; household_id: number }>('/api/sim/sessions', null, { method: 'POST' });
        setToken(s.token);
        setHouseholdId(s.household_id);
        setMode('sandbox');
      } catch {
        setMode('preview');
      }
    })();
  }, [accountToken]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const getSimDevice = () =>
    run(async () => {
      let c = 'DEMO-2345';
      let serial = 'sim-preview';
      if (mode !== 'preview') {
        const f = await call<{ claim_code: string; serial: string; qr_payload: string }>('/api/sim/factory', null, { method: 'POST' });
        c = f.claim_code;
        serial = f.serial;
      }
      const qr = await QRCode.toDataURL(`stillhot://claim?d=${serial}&c=${c}`, { margin: 1, width: 220 });
      setSticker({ code: c, qr, serial });
      setCode(c);
    });

  const claim = () =>
    run(async () => {
      if (mode !== 'preview') {
        const d = await call<{ id: number }>('/api/devices/claim', token, { method: 'POST', body: JSON.stringify({ claim_code: code, household_id: householdId, name }) });
        setDeviceId(d.id);
        const ms = await call<Array<{ display_name: string; role: string }>>(`/api/households/${householdId}/members`, token);
        setMembers(ms.filter((m) => m.role !== 'parent').map((m) => m.display_name));
      } else {
        setMembers(['You']);
      }
      setStep(2);
    });

  const saveMount = () =>
    run(async () => {
      if (mode !== 'preview' && deviceId) {
        await call(`/api/devices/${deviceId}`, token, { method: 'PATCH', body: JSON.stringify({ mount_height_cm: height, mount_angle_deg: tilt }) });
      }
      setStep(3);
    });

  const saveInvites = () =>
    run(async () => {
      const real = invites.filter((i) => i.name.trim());
      if (mode !== 'preview') {
        for (const i of real) {
          const isEmail = i.contact.includes('@');
          await call(`/api/households/${householdId}/members`, token, {
            method: 'POST',
            body: JSON.stringify({ display_name: i.name.trim(), email: isEmail ? i.contact : null, phone: !isEmail && i.contact ? i.contact : null }),
          });
        }
      }
      setMembers((m) => [...m, ...real.map((i) => i.name.trim())]);
      setStep(4);
    });

  const sendTest = () =>
    run(async () => {
      if (mode !== 'preview' && deviceId) {
        const r = await call<{ recipient_names: string[] }>(`/api/devices/${deviceId}/test-alert`, token, { method: 'POST' });
        setTestSent(r.recipient_names);
      } else {
        setTestSent(members);
      }
    });

  const elapsed = Math.round((Date.now() - startedAt.current) / 1000);
  const mount = evaluateMount(height, tilt);
  const codeOk = CODE_RE.test(code.trim());

  if (!mode) {
    return (
      <div className="container-page max-w-4xl py-10">
        <h1>Set up StillHot</h1>
        <p className="mt-3 text-muted">Getting ready…</p>
      </div>
    );
  }

  return (
    <div className="container-page max-w-4xl py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1>Set up StillHot</h1>
          <p className="mt-2 text-[1.05rem] text-muted">About 5 minutes. No tools, no wiring, no app for your parent.</p>
        </div>
        {mode === 'preview' ? <Badge tone="slate" icon="wifiOff">Preview: nothing is saved</Badge> : <SimulatedBadge />}
      </div>
      {mode === 'sandbox' ? (
        <Callout tone="simulated" className="mt-4" title="You're not signed in, so this uses a practice household">
          Everything works for real against the backend, in a sandbox that&rsquo;s deleted after 2 hours. <Link to="/app">Sign in</Link> to set up a demo household instead.
        </Callout>
      ) : null}
      {mode === 'preview' ? (
        <Callout tone="offline" className="mt-4" title={DEMO_MODE ? 'Online demo: nothing is saved' : "The backend isn't running"}>
          {DEMO_MODE
            ? 'You can walk through every step. This online demo has no backend, so nothing is saved and no messages are sent.'
            : 'You can walk through every step, but nothing is saved and no messages are sent.'}
        </Callout>
      ) : null}

      <div className="mt-7">
        <Stepper step={done ? STEPS.length : step} />
      </div>
      {error ? (
        <Callout tone="attention" role="alert" className="mt-4" title="That didn't work">
          {error}
        </Callout>
      ) : null}

      {done ? (
        <Card className="page-enter mt-6 text-center sm:p-10">
          <span className="mx-auto inline-flex h-20 w-20 items-center justify-center rounded-full bg-ok-soft text-ok shadow-[0_0_0_10px_var(--ok-soft)]" aria-hidden>
            <Icon name="check" size={40} strokeWidth={3} />
          </span>
          <h2 className="mt-6 text-[1.7rem]">All set</h2>
          <p className="mx-auto mt-2 max-w-xl text-[1.1rem]">
            &ldquo;{name}&rdquo; is watching the stove. Set up in {Math.floor(elapsed / 60)} min {elapsed % 60} s{elapsed < 300 ? ', under the 5-minute target.' : '.'}
          </p>
          <ul className="mx-auto mt-6 grid max-w-xl grid-cols-1 gap-2.5 rounded-lg bg-surface-2 p-4 text-left">
            <li className="flex gap-2.5"><Icon name="heart" className="mt-0.5 shrink-0 text-primary" /> Talk with your parent about StillHot and record their agreement in the family app.</li>
            <li className="flex gap-2.5"><Icon name="hand" className="mt-0.5 shrink-0 text-primary" /> Show them the big button: pressing it means &ldquo;I&rsquo;m here&rdquo;.</li>
            <li className="flex gap-2.5"><Icon name="info" className="mt-0.5 shrink-0 text-primary" /> StillHot is a reminder, not a safety device. It doesn&rsquo;t turn off the stove.</li>
          </ul>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {mode === 'account' ? (
              <Link to={`/app/households/${householdId}?tab=consent`} className="inline-flex min-h-12 items-center rounded-md bg-primary px-5 font-bold text-on-primary no-underline">
                Open the family app
              </Link>
            ) : (
              <Link to="/simulator" className="inline-flex min-h-12 items-center rounded-md bg-primary px-5 font-bold text-on-primary no-underline">
                Try it in the simulator
              </Link>
            )}
          </div>
        </Card>
      ) : step === 0 ? (
        <StepShell
          title="Find the code on the back"
          intro="Every StillHot has a sticker with a QR code and an 8-character code."
          next={
            <Button size="lg" iconRight="chevronRight" disabled={!codeOk} onClick={() => setStep(1)} data-testid="setup-next">
              Next
            </Button>
          }
        >
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="grid grid-cols-1 content-start gap-4">
              <TextField
                label="Code on the sticker"
                placeholder="ABCD-2345"
                value={code}
                onChange={(e) => setCode(formatCode(e.target.value))}
                hint={
                  codeOk ? (
                    <span className="inline-flex items-center gap-1.5 font-bold text-ok">
                      <Icon name="checkCircle" size={18} /> That looks like a StillHot code
                    </span>
                  ) : (
                    'Letters and numbers, like ABCD-2345.'
                  )
                }
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="[&_input]:font-mono [&_input]:text-[1.15rem] [&_input]:tracking-[0.12em]"
              />
              <CameraScan onCode={(c) => setCode(c.toUpperCase())} />
              <Button variant="secondary" icon="sparkle" onClick={() => void getSimDevice()} loading={busy}>
                No device? Use a simulated one
              </Button>
            </div>
            {sticker ? (
              <figure className="page-enter flex flex-col items-center gap-2 rounded-lg border-2 border-dashed border-primary/40 bg-primary-soft/40 p-4">
                <img src={sticker.qr} alt={`QR code for simulated StillHot ${sticker.serial}`} className="h-44 w-44 rounded-md bg-white p-1" />
                <figcaption className="text-center">
                  <span className="block font-mono text-[1.3rem] font-bold tracking-widest">{sticker.code}</span>
                  <span className="text-[0.9rem] text-muted">Simulated device sticker</span>
                </figcaption>
              </figure>
            ) : (
              <div className="flex items-center justify-center rounded-lg border-2 border-dashed border-border bg-surface-2 p-6 text-center text-muted">
                <span>
                  <span className="mx-auto mb-3 inline-flex h-20 w-20 items-center justify-center rounded-2xl bg-surface shadow-1">
                    <Icon name="qr" size={44} />
                  </span>
                  <span className="block">The sticker is on the back, next to the adhesive pad.</span>
                </span>
              </div>
            )}
          </div>
        </StepShell>
      ) : step === 1 ? (
        <StepShell
          title="Give it a name"
          intro="This is how it appears in messages, so pick something everyone will recognise."
          onBack={() => setStep(0)}
          next={
            <Button size="lg" iconRight="chevronRight" disabled={!name.trim()} loading={busy} onClick={() => void claim()} data-testid="setup-next">
              Next
            </Button>
          }
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <TextField label="Device name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
            {mode === 'account' && households.length > 1 ? (
              <SelectField label="Which home?" value={householdId ?? ''} onChange={(e) => setHouseholdId(Number(e.target.value))}>
                {households.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </SelectField>
            ) : null}
          </div>
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Name suggestions">
            {["Dad's kitchen", "Mom's kitchen", 'Kitchen', 'Cottage kitchen'].map((s) => (
              <Button key={s} size="sm" variant={name === s ? 'primary' : 'quiet'} onClick={() => setName(s)} aria-pressed={name === s}>
                {s}
              </Button>
            ))}
          </div>
        </StepShell>
      ) : step === 2 ? (
        <StepShell
          title="Mount it above the stove"
          intro="Peel the pad and stick it under the range hood, aimed at the burners. Use the guide to find the right height and angle."
          onBack={() => setStep(1)}
          next={
            <Button size="lg" iconRight="chevronRight" loading={busy} onClick={() => void saveMount()} data-testid="setup-next">
              {mount.aimed ? 'Next' : 'Continue anyway'}
            </Button>
          }
        >
          <MountingGuide height={height} tilt={tilt} onChange={(h, t) => (setHeight(h), setTilt(t))} />
        </StepShell>
      ) : step === 3 ? (
        <StepShell
          title="Who should StillHot tell?"
          intro="The first person is told 3 minutes after the kitchen chime, and everyone after 5. You can change the order any time."
          onBack={() => setStep(2)}
          next={
            <Button size="lg" iconRight="chevronRight" loading={busy} onClick={() => void saveInvites()} data-testid="setup-next">
              Next
            </Button>
          }
        >
          <p className="mb-3 font-bold">Already on the list: {members.join(', ') || 'you'}</p>
          <div className="grid grid-cols-1 gap-3">
            {invites.map((inv, i) => (
              <div key={i} className="grid grid-cols-1 gap-3 rounded-lg border border-border p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <TextField label={`Person ${members.length + i + 1}: name`} value={inv.name} onChange={(e) => setInvites(invites.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <TextField label="Email or phone" value={inv.contact} onChange={(e) => setInvites(invites.map((x, j) => (j === i ? { ...x, contact: e.target.value } : x)))} />
                <Button variant="ghost" onClick={() => setInvites(invites.filter((_, j) => j !== i))} aria-label={`Remove person ${members.length + i + 1}`}>
                  <Icon name="x" />
                </Button>
              </div>
            ))}
          </div>
          <Button variant="quiet" icon="users" className="mt-3" onClick={() => setInvites([...invites, { name: '', contact: '' }])}>
            Add another person
          </Button>
        </StepShell>
      ) : (
        <StepShell
          title="Send a test message"
          intro="Make sure messages reach everyone. Nothing will happen in the kitchen."
          onBack={() => setStep(3)}
          next={
            <Button size="lg" iconRight="check" disabled={!testSent} onClick={() => setDone(true)} data-testid="setup-finish">
              Everyone got it, finish
            </Button>
          }
        >
          <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2">
            <div className="grid grid-cols-1 content-start gap-3">
              <Button size="lg" icon="bell" loading={busy} onClick={() => void sendTest()} data-testid="send-test">
                Send test message
              </Button>
              {testSent ? (
                <Callout tone="ok" role="status" title="Test sent">
                  Sent to {testSent.join(', ')}. Ask them to check their phone or email.
                </Callout>
              ) : null}
              <p className="text-[0.95rem] text-muted">Didn&rsquo;t arrive? Check the email address or phone number, and that notifications are allowed for StillHot.</p>
            </div>
            <PhoneFrame label="Preview of the test message" className="max-w-[18rem]">
              {testSent ? (
                <div className="rounded-[1.1rem] border-2 border-primary/40 bg-surface p-3 shadow-1">
                  <p className="text-[0.8rem] font-bold text-muted">StillHot</p>
                  <p className="font-bold">StillHot test message</p>
                  <p className="text-[0.95rem]">This is a test from StillHot. If you can read this, alerts will reach you here.</p>
                </div>
              ) : (
                <p className="p-4 text-center text-muted">Waiting for the test…</p>
              )}
            </PhoneFrame>
          </div>
        </StepShell>
      )}
    </div>
  );
}
