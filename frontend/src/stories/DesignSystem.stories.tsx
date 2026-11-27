/**
 * Design system stories: tokens and every UI primitive, each with the states
 * that apply (default, loading, empty, error, offline, alert).
 */
import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import {
  Badge,
  Button,
  Callout,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  EstimateBadge,
  Icon,
  ICON_NAMES,
  OfflineState,
  PhoneFrame,
  ScrollRegion,
  SelectField,
  SimulatedBadge,
  Skeleton,
  Slider,
  StatusPill,
  Switch,
  Tabs,
  TextField,
} from '@/components/ui';

const meta: Meta = { title: 'Design system' };
export default meta;
type Story = StoryObj;

const TOKENS = [
  ['--bg', 'Page background'],
  ['--surface', 'Cards'],
  ['--surface-2', 'Sunken areas'],
  ['--text', 'Body text'],
  ['--text-muted', 'Secondary text (≥ 4.5:1)'],
  ['--primary', 'Actions (calm teal)'],
  ['--ok', 'Idle / resolved'],
  ['--info', 'Information, sensor check'],
  ['--muted', 'Offline'],
  ['--heat-1', 'Heat ramp 1: cooking'],
  ['--heat-2', 'Heat ramp 2: hot, no one seen'],
  ['--heat-3', 'Heat ramp 3: chiming'],
  ['--heat-4', 'Heat ramp 4: family told'],
];

export const Tokens: Story = {
  render: () => (
    <div className="grid grid-cols-1 gap-6">
      <section>
        <h2>Colour</h2>
        <p className="text-muted">Warm neutral base; the heat ramp is used only for escalating states, always with an icon and a label.</p>
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {TOKENS.map(([v, label]) => (
            <li key={v} className="rounded-md border border-border bg-surface p-2">
              <span className="block h-12 rounded-sm border border-border" style={{ background: `var(${v})` }} />
              <code className="mt-1 block text-[0.85rem]">{v}</code>
              <span className="text-[0.85rem] text-muted">{label}</span>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2>Type</h2>
        <p>Atkinson Hyperlegible, base 18 px, scalable to 130% in-app and 200% with browser zoom.</p>
        <h1>Heading 1</h1>
        <h2>Heading 2</h2>
        <h3>Heading 3</h3>
        <p className="text-muted">Muted body text</p>
      </section>
      <section>
        <h2>Shape &amp; motion</h2>
        <p>Radius 8 / 14 / 22 px. Touch targets ≥ 48 px. Transitions ≤ 240 ms, disabled for reduced-motion users.</p>
      </section>
      <section>
        <h2>Icons</h2>
        <ul className="mt-2 flex flex-wrap gap-3">
          {ICON_NAMES.map((n) => (
            <li key={n} className="flex w-24 flex-col items-center gap-1 rounded-md border border-border bg-surface p-2 text-[0.8rem]">
              <Icon name={n} /> {n}
            </li>
          ))}
        </ul>
      </section>
    </div>
  ),
};

export const Buttons: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <Button icon="check">Acknowledge</Button>
      <Button variant="secondary" icon="call">I&rsquo;m calling</Button>
      <Button variant="quiet">False alarm</Button>
      <Button variant="ghost" icon="reset">Reset</Button>
      <Button variant="attention" icon="attention">Attention</Button>
      <Button loading>Loading</Button>
      <Button disabled>Disabled</Button>
      <Button size="lg" icon="play">Large</Button>
    </div>
  ),
};

export const StatusPills: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <StatusPill status="idle" />
      <StatusPill status="cooking" />
      <StatusPill status="attention" />
      <StatusPill status="offline" />
      <StatusPill status="check" />
      <StatusPill status="attention" label="Attention, acknowledged" size="lg" />
    </div>
  ),
};

export const Badges: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <SimulatedBadge />
      <EstimateBadge />
      {(['neutral', 'primary', 'ok', 'info', 'slate', 'heat-1', 'heat-2', 'heat-3', 'heat-4'] as const).map((t) => (
        <Badge key={t} tone={t}>{t}</Badge>
      ))}
    </div>
  ),
};

export const Callouts: Story = {
  render: () => (
    <div className="grid grid-cols-1 gap-3">
      <Callout tone="info" title="Information">Plain, specific, with a next step.</Callout>
      <Callout tone="ok" title="All good">Someone is back in Dad&rsquo;s kitchen.</Callout>
      <Callout tone="warm" title="Not quite aimed yet">Tilt the sensor back a little.</Callout>
      <Callout tone="attention" title="Dad&rsquo;s stove is still hot" role="alert">No one&rsquo;s been in the kitchen for 8 minutes. Can you check in?</Callout>
      <Callout tone="simulated" title="Simulated device">Nothing here is a real home.</Callout>
      <Callout tone="offline" title="Offline">The kitchen chime still works.</Callout>
    </div>
  ),
};

/** Default, loading, empty, error and offline states. */
export const States: Story = {
  render: () => (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Card>
        <CardHeader title="Default" subtitle="A card with content" />
        <p>Stove got hot at 5:12 pm. Dad was in the kitchen.</p>
      </Card>
      <Card>
        <CardHeader title="Loading" />
        <Skeleton className="h-24" label="Loading events" />
      </Card>
      <EmptyState icon="clock" title="Nothing yet">Cooking events will show up here.</EmptyState>
      <ErrorState onRetry={() => undefined} />
      <OfflineState />
    </div>
  ),
};

function FormsDemo() {
  const [on, setOn] = useState(true);
  const [v, setV] = useState(5);
  return (
    <div className="grid max-w-md grid-cols-1 gap-4">
      <TextField label="Device name" defaultValue="Dad's kitchen" hint="Shown in messages." />
      <TextField label="Code on the sticker" defaultValue="ABCD" error="That code is too short." />
      <SelectField label="How you talked">
        <option>In person</option>
        <option>On the phone</option>
      </SelectField>
      <Switch label="Weekly peace-of-mind email" description="A short Monday summary." checked={on} onCheckedChange={setOn} />
      <Slider label="Heat" min={0} max={10} value={v} onChange={setV} format={(x) => (x === 0 ? 'Off' : `${x} of 10`)} />
    </div>
  );
}

export const Forms: Story = { render: () => <FormsDemo /> };

export const TabsAndScroll: Story = {
  render: () => (
    <Tabs
      label="Example"
      items={[
        { value: 'a', label: 'Today', content: <p>Today&rsquo;s events.</p> },
        {
          value: 'b',
          label: 'Wide table',
          content: (
            <ScrollRegion label="Wide table">
              <table className="min-w-[50rem]">
                <tbody>
                  <tr>{Array.from({ length: 10 }).map((_, i) => <td key={i} className="p-2">Column {i + 1}</td>)}</tr>
                </tbody>
              </table>
            </ScrollRegion>
          ),
        },
      ]}
    />
  ),
};

export const Phone: Story = {
  render: () => (
    <PhoneFrame label="Example phone">
      <div className="rounded-[1.1rem] border-2 border-heat-3/50 bg-surface p-3">
        <p className="font-bold">Dad&rsquo;s stove is still hot</p>
        <p>Dad&rsquo;s stove has been hot for 13 minutes and no one&rsquo;s been in the kitchen for 8 minutes. Can you check in?</p>
      </div>
    </PhoneFrame>
  ),
};
