/**
 * /app — the caregiver dashboard. Mobile-first. Calm status, plain-language
 * timeline, one-tap replies, recipients & quiet hours, weekly summary and the
 * parent-consent screen. Needs the backend; says so plainly if it's not running.
 */
import { useQuery } from '@tanstack/react-query';
import { Link, Route, Routes, useParams, useSearchParams } from 'react-router';
import { Button, Callout, Card, CardHeader, ErrorState, Icon, OfflineState, SimulatedBadge, Skeleton, StatusPill, Tabs } from '@/components/ui';
import { backendAvailable, DEMO_MODE, useAuth, type HouseholdOut } from '@/lib/api';
import { possessive } from '@/lib/format';
import { AlertBanner } from './AlertBanner';
import { ConsentPanel } from './Consent';
import { DeviceCard } from './DeviceCard';
import { Login } from './Login';
import { Recipients } from './Recipients';
import { Timeline } from './Timeline';
import { WeeklySummary } from './WeeklySummary';
import { useActiveAlerts, useDevices, useEvents, useHousehold, useHouseholds, useLiveHousehold, useMembers, useTestAlert } from './api';

function HouseholdList() {
  const q = useHouseholds();
  const setToken = useAuth((s) => s.setToken);
  return (
    <div className="container-page max-w-4xl py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1>Hi Amina</h1>
          <p className="mt-1 text-muted">The kitchens you look after.</p>
        </div>
        <Button variant="ghost" onClick={() => setToken(null)}>
          Sign out
        </Button>
      </div>
      <div className="mt-6 grid grid-cols-1 gap-4">
        {q.isLoading ? <Skeleton className="h-28" label="Loading households" /> : null}
        {q.isError ? <ErrorState onRetry={() => void q.refetch()} /> : null}
        {q.data?.map((h) => <HouseholdCard key={h.id} h={h} />)}
      </div>
      <Callout tone="simulated" className="mt-6" title="These homes run on simulated devices">
        {DEMO_MODE ? (
          <>
            A recorded week from each kitchen. Dad&rsquo;s place has a live alert you can reply to, and the{' '}
            <Link to="/simulator?scenario=04-walked-away-and-left">Kitchen Simulator</Link> plays the stories step by step.
          </>
        ) : (
          <>
            Run <code className="font-mono">make sim</code> to start looping stories in all three, so you can watch the dashboard react.
          </>
        )}
      </Callout>
    </div>
  );
}

function HouseholdCard({ h }: { h: HouseholdOut }) {
  return (
    <Link to={`/app/households/${h.id}`} className="block rounded-lg no-underline">
      <Card className="transition-colors hover:border-primary">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Icon name="home" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[1.2rem] text-text">{h.name}</h2>
            <p className="text-[0.95rem] text-muted">
              {possessive(h.parent_label)} kitchen{h.plan === 'alert_plan' ? ' · Alert plan' : ''}
              {!h.consent_recorded && h.parent_label !== 'You' ? ' · Agreement not recorded yet' : ''}
            </p>
          </div>
          <StatusPill status={h.status} size="lg" />
          <Icon name="chevronRight" className="text-muted" />
        </div>
      </Card>
    </Link>
  );
}

function TodayTab({ household }: { household: HouseholdOut }) {
  const devices = useDevices(household.id);
  const events = useEvents(household.id);
  const test = useTestAlert(household.id);
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_1.2fr]">
      <div className="grid grid-cols-1 content-start gap-4">
        {devices.isLoading ? <Skeleton className="h-40" label="Loading devices" /> : null}
        {devices.isError ? <ErrorState onRetry={() => void devices.refetch()} /> : null}
        {devices.data?.map((d) => <DeviceCard key={d.id} device={d} onTest={() => test.mutate(d.id)} testing={test.isPending} />)}
        {test.isSuccess ? (
          <Callout tone="ok" role="status" title="Test message sent">
            Sent to {test.data.recipient_names.join(', ')}. Check that everyone received it.
          </Callout>
        ) : null}
        {devices.data?.length === 0 ? (
          <Callout tone="info" title="No StillHot here yet" action={<Link to="/setup">Set one up (5 minutes)</Link>} />
        ) : null}
      </div>
      <Card>
        <CardHeader title="What happened" subtitle="Cooking events in plain language. No minute-by-minute tracking." />
        {events.isLoading ? <Skeleton className="h-64" label="Loading events" /> : null}
        {events.isError ? <ErrorState onRetry={() => void events.refetch()} /> : null}
        {events.data ? <Timeline events={events.data} /> : null}
      </Card>
    </div>
  );
}

function PrivacyNote({ household }: { household: HouseholdOut }) {
  return (
    <Card>
      <CardHeader title="Respecting privacy" />
      <ul className="grid grid-cols-1 gap-2">
        {[
          'No camera and no microphone.',
          `You see cooking events, not ${possessive(household.parent_label).toLowerCase()} movements minute by minute.`,
          'Raw readings are deleted after 7 days.',
          'Only people on this list can see this household.',
        ].map((t) => (
          <li key={t} className="flex gap-2.5">
            <Icon name="check" className="mt-0.5 shrink-0 text-ok" /> {t}
          </li>
        ))}
      </ul>
      <Link to="/privacy" className="mt-3 inline-block">
        Read the full privacy notice
      </Link>
    </Card>
  );
}

function HouseholdView() {
  const id = Number(useParams().id);
  const [params, setParams] = useSearchParams();
  const household = useHousehold(id);
  const alerts = useActiveAlerts(id);
  const members = useMembers(id);
  const live = useLiveHousehold(id);
  const tab = params.get('tab') ?? 'today';

  if (household.isLoading) return <div className="container-page py-8"><Skeleton className="h-96" label="Loading household" /></div>;
  if (household.isError || !household.data) {
    return (
      <div className="container-page py-8">
        <ErrorState title="We couldn't open this household">It may have been removed, or you may not be on its list.</ErrorState>
      </div>
    );
  }
  const h = household.data;
  return (
    <div className="container-page max-w-6xl py-6 sm:py-8">
      <Link to="/app" className="inline-flex min-h-12 items-center gap-1 font-bold no-underline">
        <Icon name="chevronLeft" size={18} /> All households
      </Link>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto">{h.name}</h1>
        <SimulatedBadge label="Simulated devices" />
        <span className="inline-flex items-center gap-1.5 text-[0.9rem] font-bold text-muted" aria-live="polite">
          <span className={live === 'open' ? 'h-2.5 w-2.5 rounded-full bg-ok' : 'h-2.5 w-2.5 rounded-full bg-slate'} aria-hidden />
          {live === 'open' ? 'Live' : 'Reconnecting…'}
        </span>
      </div>
      {!h.consent_recorded && h.parent_label !== 'You' ? (
        <Callout tone="info" className="mt-4" title={`Have you talked with ${h.parent_label} about StillHot?`} action={<Button variant="secondary" size="sm" onClick={() => setParams({ tab: 'consent' })}>Record their agreement</Button>} />
      ) : null}
      <div className="mt-4 grid grid-cols-1 gap-4">
        {alerts.data?.map((a) => <AlertBanner key={a.id} alert={a} household={h} />)}
      </div>
      <Tabs
        className="mt-5"
        label="Household sections"
        value={tab}
        onValueChange={(v) => setParams(v === 'today' ? {} : { tab: v })}
        items={[
          { value: 'today', label: 'Today', content: <TodayTab household={h} /> },
          {
            value: 'people',
            label: 'People & order',
            content: members.data ? <Recipients householdId={h.id} members={members.data} parentLabel={h.parent_label} /> : <Skeleton className="h-64" label="Loading people" />,
          },
          { value: 'summary', label: 'Weekly summary', content: <WeeklySummary householdId={h.id} /> },
          {
            value: 'consent',
            label: 'Agreement & privacy',
            content: (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.3fr_1fr]">
                <ConsentPanel household={h} />
                <PrivacyNote household={h} />
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}

/** Shown on the static web build, where the family app runs on a recording in the browser. */
function DemoNote() {
  return (
    <div className="container-page pt-6">
      <Callout tone="simulated" title="Online demo">
        Fictional households, recorded from the StillHot backend and replayed in your browser. Nothing you do here is sent anywhere, and reloading
        the page starts the demo over.
      </Callout>
    </div>
  );
}

export default function DashboardPage() {
  const token = useAuth((s) => s.token);
  const health = useQuery({ queryKey: ['health'], queryFn: () => backendAvailable(2000), staleTime: 15_000, enabled: !DEMO_MODE });

  if (DEMO_MODE) {
    if (!token) return <Login />;
    return (
      <>
        <DemoNote />
        <Routes>
          <Route index element={<HouseholdList />} />
          <Route path="households/:id" element={<HouseholdView />} />
        </Routes>
      </>
    );
  }
  if (health.isLoading) return <div className="container-page py-10"><Skeleton className="h-64" label="Checking the connection" /></div>;
  if (!health.data) {
    return (
      <div className="container-page max-w-3xl py-10">
        <h1 className="mb-4">Family app</h1>
        <OfflineState
          title="The StillHot backend isn't running"
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Button variant="secondary" icon="reset" onClick={() => void health.refetch()}>
                Try again
              </Button>
              <Link to="/simulator" className="inline-flex min-h-12 items-center rounded-md px-4 font-bold">
                Use the offline simulator instead
              </Link>
            </div>
          }
        >
          The family app shows real data from the backend, so there&rsquo;s nothing to show offline. Start everything with <code className="font-mono">make dev</code>.
        </OfflineState>
      </div>
    );
  }
  if (!token) return <Login />;
  return (
    <Routes>
      <Route index element={<HouseholdList />} />
      <Route path="households/:id" element={<HouseholdView />} />
    </Routes>
  );
}
