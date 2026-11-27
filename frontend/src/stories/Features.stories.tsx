/**
 * Feature component stories with fictional data: default, empty, alert,
 * offline and error states where they apply.
 */
import type { Meta, StoryObj } from '@storybook/react';
import { STATES, type State } from '@/detection/detector';
import type { AlertOut, DeviceOut, EventOut, HouseholdOut } from '@/lib/api';
import { AlertBanner } from '@/features/dashboard/AlertBanner';
import { DeviceCard } from '@/features/dashboard/DeviceCard';
import { Timeline } from '@/features/dashboard/Timeline';
import { ScreenMock } from '@/features/journeys/ScreenMock';
import { FamilyPhone } from '@/features/simulator/components/FamilyPhone';
import { KitchenScene } from '@/features/simulator/components/KitchenScene';
import { StateDiagram } from '@/features/simulator/components/StateDiagram';
import { TempChart } from '@/features/simulator/components/TempChart';
import { DEFAULT_WORLD } from '@/features/simulator/engine/kitchen';
import type { HistoryPoint, PhoneNote } from '@/features/simulator/engine/store';
import { MountingGuide } from '@/features/setup/MountingGuide';

const meta: Meta = { title: 'Features' };
export default meta;
type Story = StoryObj;

const now = new Date().toISOString();
const household: HouseholdOut = { id: 1, name: "Dad's place", parent_label: 'Dad', parent_name: 'Yusuf', timezone: 'America/Toronto', plan: 'basic', weekly_summary_day: 0, sandbox: false, consent_recorded: true, status: 'attention' };
const alert = (status: string): AlertOut => ({ id: 1, household_id: 1, device_id: 1, status, opened_at: now, highest_step: 'primary', acknowledged_at: null, acknowledged_by_member_id: null, ack_kind: status === 'acknowledged' ? 'calling' : null, resolved_at: null, resolved_by: null, rearm_count: 0, headline: status === 'open' ? "Dad's stove is still hot and no one's in the kitchen" : "Dad's stove is still hot (acknowledged)" });
const device = (state: string, status: DeviceOut['status'], label: string, online = true): DeviceOut => ({ id: 1, serial: 'demo-0001', household_id: 1, name: 'Kitchen', connectivity: 'wifi', power: 'usb', firmware_version: 'sim-1.0.0', simulated: true, state, status, status_label: label, surface_c: 40, ambient_c: 22, battery_pct: null, online, last_seen_at: online ? now : null, mount_height_cm: 65, mount_angle_deg: 15 });
const events: EventOut[] = [
  { id: 3, household_id: 1, device_id: 1, alert_id: 1, ts: now, kind: 'alert_family', severity: 'attention', text: 'At 5:20 pm StillHot let Amina know.', data: {} },
  { id: 2, household_id: 1, device_id: 1, alert_id: 1, ts: now, kind: 'alert_local', severity: 'attention', text: 'At 5:17 pm the stove had been hot with no one around for 5 minutes. StillHot chimed in the kitchen.', data: {} },
  { id: 1, household_id: 1, device_id: 1, alert_id: null, ts: now, kind: 'cooking_started', severity: 'info', text: 'Stove got hot at 5:02 pm. Dad was in the kitchen.', data: {} },
];
const notes: PhoneNote[] = [
  { id: 'a', t: 890, kind: 'push', title: "Dad's stove is still hot", body: "Dad's stove has been hot for 13 minutes and no one's been in the kitchen for 8 minutes. Can you check in?", actionable: true },
];
const history: HistoryPoint[] = Array.from({ length: 80 }).map((_, i) => {
  const t = i * 10;
  const surface = t < 60 ? 22 : Math.min(110, 22 + (t - 60) * 0.37);
  return { t, surface, ambient: 22, threshold: 47, presence: t < 420 ? 1 : 0, state: surface > 47 ? (t < 500 ? 'COOKING_ATTENDED' : 'UNATTENDED_HOT') : 'IDLE' };
});

export const AlertBannerOpen: Story = { name: 'Alert banner: alert', render: () => <AlertBanner alert={alert('open')} household={household} /> };
export const AlertBannerAcknowledged: Story = { name: 'Alert banner: acknowledged', render: () => <AlertBanner alert={alert('acknowledged')} household={household} /> };

export const DeviceCards: Story = {
  name: 'Device card: every status',
  render: () => (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <DeviceCard device={device('IDLE', 'idle', 'Idle')} onTest={() => undefined} />
      <DeviceCard device={device('COOKING_ATTENDED', 'cooking', 'Cooking')} />
      <DeviceCard device={device('FAMILY_ALERT', 'attention', 'Attention')} />
      <DeviceCard device={device('IDLE', 'offline', 'Offline', false)} />
      <DeviceCard device={device('SENSOR_FAULT', 'check', 'Needs a check')} />
    </div>
  ),
};

export const TimelineDefault: Story = { name: 'Timeline: default', render: () => <Timeline events={events} /> };
export const TimelineEmpty: Story = { name: 'Timeline: empty', render: () => <Timeline events={[]} /> };

export const PhoneEmpty: Story = { name: 'Family phone: empty', render: () => <FamilyPhone notes={[]} onRespond={() => undefined} clockT={0} /> };
export const PhoneAlert: Story = { name: 'Family phone: alert', render: () => <FamilyPhone notes={notes} onRespond={() => undefined} clockT={900} /> };
export const PhoneLate: Story = {
  name: 'Family phone: delivered late (offline)',
  render: () => <FamilyPhone notes={[{ ...notes[0], late: true, actionable: false, response: 'calling' }]} onRespond={() => undefined} clockT={1100} />,
};

export const Chart: Story = { name: 'Temperature chart: default', render: () => <TempChart history={history} /> };
export const ChartEmpty: Story = { name: 'Temperature chart: empty', render: () => <TempChart history={[]} /> };

export const Diagram: Story = {
  name: 'State machine: every state',
  render: () => (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
      {STATES.map((s: State) => (
        <figure key={s}>
          <StateDiagram current={s} from={null} transitionAt={null} />
          <figcaption className="text-center font-bold">{s}</figcaption>
        </figure>
      ))}
    </div>
  ),
};

const sceneProps = {
  pan: [140, 22, 22, 22],
  element: [120, 22, 22, 22],
  reading: 62.4,
  locked: false,
  onPerson: () => undefined,
  onBurner: () => undefined,
  onPot: () => undefined,
  onOven: () => undefined,
  onButton: () => undefined,
};
export const Kitchen: Story = { name: 'Kitchen: cooking', render: () => <KitchenScene {...sceneProps} world={{ ...DEFAULT_WORLD, burners: [6, 0, 0, 0] }} state="COOKING_ATTENDED" chime={false} sensorView={false} /> };
export const KitchenAlert: Story = {
  name: 'Kitchen: alert + sensor view',
  render: () => <KitchenScene {...sceneProps} world={{ ...DEFAULT_WORLD, burners: [6, 0, 0, 0], person: 'out' }} state="LOCAL_ALERT" chime sensorView />,
};
export const KitchenOffline: Story = {
  name: 'Kitchen: offline, sensor fault',
  render: () => <KitchenScene {...sceneProps} reading={null} world={{ ...DEFAULT_WORLD, wifi: false, sensorBlocked: true }} state="SENSOR_FAULT" chime={false} sensorView />,
};

export const Mounting: Story = { name: 'Mounting guide', render: () => <MountingGuide height={65} tilt={20} onChange={() => undefined} /> };
export const JourneyScreens: Story = {
  name: 'Journey screens',
  render: () => (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {(['push', 'resolved', 'offline', 'battery', 'unplugged', 'falsealarm'] as const).map((id) => (
        <ScreenMock key={id} id={id} parent="Dad" />
      ))}
    </div>
  ),
};
