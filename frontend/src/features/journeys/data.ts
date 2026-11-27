/**
 * Personas, journeys and failure paths. All people are fictional; no quotes
 * are presented as real testimonials and no statistics are invented.
 * `sim` clips replay golden vectors (fictional traces) inside the storyboard.
 */
import type { State } from '@/detection/detector';

export type ScreenId =
  | 'worry'
  | 'store'
  | 'store-lte'
  | 'setup'
  | 'consent'
  | 'device'
  | 'dashboard'
  | 'dashboard-lte'
  | 'summary'
  | 'chime'
  | 'push'
  | 'push-self'
  | 'resolved'
  | 'falsealarm'
  | 'missed'
  | 'offline'
  | 'battery'
  | 'unplugged';

export type Phase = 'Trigger' | 'Purchase' | 'Setup' | 'First week' | 'First real alert' | 'Resolution' | 'Trust built';

export interface SimClip {
  scenario: string;
  from: number;
  to: number;
}

export interface Step {
  id: string;
  phase: Phase;
  title: string;
  feels: string;
  does: string;
  sees: string;
  screen: ScreenId;
  system: State | null;
  systemNote: string;
  sim?: SimClip;
}

export interface Persona {
  id: 'amina' | 'yusuf' | 'grace' | 'daniel';
  name: string;
  age: number;
  role: string;
  summary: string;
  context: string[];
  needs: string[];
  worries: string[];
  parentLabel: string;
}

export interface FailurePath {
  id: 'false-alarm' | 'missed-alert' | 'offline' | 'battery-low' | 'unplugged';
  title: string;
  whatHappens: string;
  recovery: string[];
  screen: ScreenId;
  system: State | null;
  sim?: SimClip;
}

export const PERSONAS: Persona[] = [
  {
    id: 'amina',
    name: 'Amina',
    age: 48,
    role: 'Caregiver who pays',
    summary: 'Works full-time and lives 40 minutes from her father. She worries about the stove but refuses to spy on him.',
    context: ['Lives 40 min away', 'Works full-time', 'Brother Omar helps on weekends', 'Neighbour Lena has a key'],
    needs: ['Know when it matters, and only then', 'Something Dad will accept', 'A clear next step when a message arrives'],
    worries: ['Being alarmed for nothing', 'Making Dad feel watched', 'An alert she misses at work'],
    parentLabel: 'Dad',
  },
  {
    id: 'yusuf',
    name: 'Yusuf',
    age: 79,
    role: "Amina's father, lives alone",
    summary: 'Proud, independent, still cooks every day. Some early forgetfulness. Has Wi-Fi for video calls with his grandchildren.',
    context: ['Lives alone', 'Cooks daily', 'Early forgetfulness', 'Home Wi-Fi'],
    needs: ['No app, no routine, nothing to charge', 'Not to be nagged', 'To stay in charge of his own kitchen'],
    worries: ['Being treated like a child', 'Gadgets that beep for no reason', 'Cameras in his home'],
    parentLabel: 'Dad',
  },
  {
    id: 'grace',
    name: 'Grace',
    age: 82,
    role: 'No home internet',
    summary: 'Lives in an apartment with no internet. Her daughter Ruth lives 3 hours away. The cellular alert-plan path.',
    context: ['No home internet', 'Daughter Ruth, 3 h away', "Ruth's husband prefers texts to apps"],
    needs: ['Works without Wi-Fi', 'Texts for family who avoid apps', 'Nothing for Grace to set up'],
    worries: ['Monthly costs', 'Poor cell signal in the building'],
    parentLabel: 'Mom',
  },
  {
    id: 'daniel',
    name: 'Daniel',
    age: 34,
    role: 'Single homeowner, buys for himself',
    summary: 'Busy, cooks a lot, once drove back from the gym because he wasn’t sure the stove was off.',
    context: ['Lives alone', 'Self-buyer', 'Friend as backup contact'],
    needs: ['Peace of mind when he leaves home', 'No subscription for the basics', 'Quick setup'],
    worries: ['False alarms when he slow-cooks on purpose'],
    parentLabel: 'You',
  },
];

export const JOURNEYS: Record<Persona['id'], Step[]> = {
  amina: [
    {
      id: 'a1', phase: 'Trigger', title: 'The near miss',
      feels: 'Uneasy, and guilty for not being there.',
      does: 'Gets a call at work from Lena, Dad’s neighbour: the hallway smelled of burnt soup. Dad was fine, and embarrassed.',
      sees: 'A missed call from Lena in the middle of a meeting.',
      screen: 'worry', system: null, systemNote: 'No StillHot yet.',
    },
    {
      id: 'a2', phase: 'Purchase', title: 'Looking for something that isn’t a camera',
      feels: 'Wary of anything that feels like spying on Dad.',
      does: 'Rules out cameras (Dad says no) and stove shut-off kits (gas stove, needs an installer). Chooses StillHot: stick-on, no camera, no app for Dad.',
      sees: 'A product page that says plainly what StillHot is not.',
      screen: 'store', system: null, systemNote: 'Device $50 CAD, one-time (directional price).',
    },
    {
      id: 'a3', phase: 'Setup', title: 'Sunday visit, five minutes',
      feels: 'Relieved it was quick, and that Dad agreed.',
      does: 'Talks it through with Dad first and records his agreement. Sticks it under the hood, scans the code, invites her brother Omar.',
      sees: 'The mounting guide turning green: “Aimed at the burners”.',
      screen: 'setup', system: 'IDLE', systemNote: 'Claimed, mounted at 65 cm, test message received by Amina and Omar.',
    },
    {
      id: 'a4', phase: 'First week', title: 'Quiet is good',
      feels: 'Reassured, and not tempted to check all the time.',
      does: 'Nothing. On Monday she reads the weekly summary over coffee.',
      sees: '“A calm week in Dad’s kitchen: 11 cooking sessions, all with Dad in the kitchen.”',
      screen: 'summary', system: 'COOKING_ATTENDED', systemNote: 'Hot, and Dad is moving around: StillHot stays silent.',
      sim: { scenario: '02-simmer-while-present', from: 0, to: 900 },
    },
    {
      id: 'a5', phase: 'First real alert', title: 'Tuesday, 5:20 pm',
      feels: 'A jolt. But the message is calm and tells her what to do.',
      does: 'Dad left for the pharmacy with soup on the stove. Five minutes later the kitchen chimed; three minutes after that her phone buzzed. She taps “I’m calling”.',
      sees: '“Dad’s stove has been hot for 13 minutes and no one’s been in the kitchen for 8 minutes. Can you check in?”',
      screen: 'push', system: 'FAMILY_ALERT', systemNote: 'Ladder: chime at T+0, Amina at T+3 min, everyone at T+5 min.',
      sim: { scenario: '04-walked-away-and-left', from: 400, to: 1020 },
    },
    {
      id: 'a6', phase: 'Resolution', title: 'Lena has a key',
      feels: 'Relief, and grateful for the plan B.',
      does: 'Dad doesn’t pick up, so she calls Lena, who walks over and turns off the burner. Omar already saw “Amina is calling Dad” and didn’t pile on.',
      sees: '“All good: someone is back in Dad’s kitchen. No action needed.”',
      screen: 'resolved', system: 'COOLING', systemNote: 'Presence resolved the alert; cooling confirmed; everyone told it’s over.',
      sim: { scenario: '04-walked-away-and-left', from: 1200, to: 1700 },
    },
    {
      id: 'a7', phase: 'Trust built', title: 'A routine, not a worry',
      feels: 'Trust, because it doesn’t cry wolf.',
      does: 'Adds Lena to the list with quiet hours (10 pm to 8 am). Talks with Dad about the evening: it wasn’t a scolding, just a check-in.',
      sees: 'A calm dashboard: Idle, and a plain timeline of cooking events.',
      screen: 'dashboard', system: 'IDLE', systemNote: 'Weeks later: one family alert, two chimes Dad handled himself.',
    },
  ],
  yusuf: [
    {
      id: 'y1', phase: 'Trigger', title: 'Amina brings it up',
      feels: 'A bit defensive. He has cooked for 50 years.',
      does: 'Listens as Amina explains: no camera, no microphone, nothing to learn.',
      sees: 'Amina, worried, at his kitchen table.',
      screen: 'consent', system: null, systemNote: 'Consent comes first, in person.',
    },
    {
      id: 'y2', phase: 'Purchase', title: 'Saying yes, on his terms',
      feels: 'Respected. It’s his decision.',
      does: 'Asks that it not beep at him all day. Agrees once he hears it only chimes if he’s been gone a while, and that he can unplug it.',
      sees: 'Amina recording his agreement in the family app.',
      screen: 'consent', system: null, systemNote: 'Agreement recorded: what it senses, who is told, how to unplug.',
    },
    {
      id: 'y3', phase: 'Setup', title: 'Nothing to learn',
      feels: 'Indifferent, which is the point.',
      does: 'Nothing. Amina sticks it above the stove. It’s plugged in, with a backup battery.',
      sees: 'A small puck with one big button: “I’m here”.',
      screen: 'device', system: 'IDLE', systemNote: 'No app and no new routine for the parent.',
    },
    {
      id: 'y4', phase: 'First week', title: 'Forgets it’s there',
      feels: 'Normal.',
      does: 'Cooks as usual. When he’s at the stove, StillHot is silent.',
      sees: 'Nothing at all.',
      screen: 'device', system: 'COOKING_ATTENDED', systemNote: 'Turning the burner off is recognised as cooling: no alert even when he leaves.',
      sim: { scenario: '01-normal-cooking', from: 0, to: 1450 },
    },
    {
      id: 'y5', phase: 'First real alert', title: 'A gentle chime',
      feels: 'Mildly surprised, not scared.',
      does: 'Sat down with the paper while a stew simmered. After five minutes with no movement, a soft chime from the kitchen. He walks in and presses the button.',
      sees: 'A blinking light and a soft chime.',
      screen: 'chime', system: 'LOCAL_ALERT', systemNote: 'Local chime first; family not told yet (3-minute grace).',
      sim: { scenario: '09-pir-dropout', from: 700, to: 1150 },
    },
    {
      id: 'y6', phase: 'Resolution', title: 'Nobody was bothered',
      feels: 'His dignity intact.',
      does: 'Carries on cooking. No one called.',
      sees: 'The light goes back to calm.',
      screen: 'summary', system: 'COOKING_ATTENDED', systemNote: 'Resolved by the button before any family message. The weekly summary says “1 reminder chime, resolved in the kitchen”.',
    },
    {
      id: 'y7', phase: 'Trust built', title: 'On his side',
      feels: 'The chime is a helper, not a minder.',
      does: 'Tells Amina he’d rather it chime than have her call every evening to check.',
      sees: 'His kitchen, unchanged.',
      screen: 'device', system: 'IDLE', systemNote: 'Fewer worried calls, more ordinary ones.',
    },
  ],
  grace: [
    {
      id: 'g1', phase: 'Trigger', title: 'No Wi-Fi, no problem?',
      feels: 'Ruth: frustrated that everything seems to need internet.',
      does: 'Ruth finds StillHot but her mother has no internet at home.',
      sees: 'The cellular option on the product page.',
      screen: 'store-lte', system: null, systemNote: 'Path for the many older adults without home internet.',
    },
    {
      id: 'g2', phase: 'Purchase', title: 'The alert plan',
      feels: 'Ruth: reassured that it’s optional and clearly priced.',
      does: 'Chooses the cellular (LTE-M) version with the alert plan: no router needed, plus text messages for her husband who avoids apps.',
      sees: 'A plain monthly price (directional) and what it adds.',
      screen: 'store-lte', system: null, systemNote: 'Plan adds: cellular, SMS fallback, more recipients.',
    },
    {
      id: 'g3', phase: 'Setup', title: 'Plugged in, it just connects',
      feels: 'Grace: curious. Ruth: amazed it didn’t ask for a Wi-Fi password.',
      does: 'On a visit, Ruth sticks it up and plugs it in. The wizard checks cell signal and aim.',
      sees: 'The mounting guide and a signal check.',
      screen: 'setup', system: 'IDLE', systemNote: 'Connectivity: cellular. Setup checks coverage first.',
    },
    {
      id: 'g4', phase: 'First week', title: 'Pasta and peace',
      feels: 'Ruth: calmer than she expected.',
      does: 'Grace boils pasta and drains it; StillHot sees the burner cooling.',
      sees: 'Ruth’s dashboard: “Cellular (alert plan)”, Idle.',
      screen: 'dashboard-lte', system: 'COOLING', systemNote: 'Pot removed and burner off: cooling, no alert.',
      sim: { scenario: '06-boiled-pot-removed', from: 0, to: 1100 },
    },
    {
      id: 'g5', phase: 'First real alert', title: 'Turned down, not off',
      feels: 'Ruth: concerned, but she has a clear next step.',
      does: 'At 9:30 pm Grace turns the soup to “warm” and goes to bed. StillHot sees it level off, still hot. It chimes, then tells Ruth. She taps “I’m calling”.',
      sees: '“Mom’s stove has been hot for … and no one’s been in the kitchen…”',
      screen: 'push', system: 'FAMILY_ALERT', systemNote: 'Cooling, then a plateau: not cooling any more, so the alert fires.',
      sim: { scenario: '12-overnight-warmer', from: 900, to: 1660 },
    },
    {
      id: 'g6', phase: 'Resolution', title: 'The phone wakes her',
      feels: 'Grace: a little sheepish. Ruth: relieved.',
      does: 'Grace answers, walks into the kitchen and turns it off.',
      sees: '“All good: someone is back in Mom’s kitchen.”',
      screen: 'resolved', system: 'COOLING', systemNote: 'Presence resolved it; the stove cools down.',
      sim: { scenario: '12-overnight-warmer', from: 1800, to: 2160 },
    },
    {
      id: 'g7', phase: 'Trust built', title: 'Coverage where there was none',
      feels: 'Ruth: worth the monthly plan.',
      does: 'Adds her husband for text messages.',
      sees: 'SMS backup listed under the alert plan.',
      screen: 'dashboard-lte', system: 'IDLE', systemNote: 'Honest limit: needs cellular coverage in the building, which setup checks.',
    },
  ],
  daniel: [
    {
      id: 'd1', phase: 'Trigger', title: 'Did I turn it off?',
      feels: 'Anxious, halfway through a workout.',
      does: 'Drives home to check the stove. It was off.',
      sees: 'His own front door, 25 minutes later.',
      screen: 'worry', system: null, systemNote: 'Secondary segment: single homeowners.',
    },
    {
      id: 'd2', phase: 'Purchase', title: '$50 and done',
      feels: 'Pragmatic.',
      does: 'Buys the device. No subscription needed for alerts to his own phone.',
      sees: 'The basic tier: one-time device price (directional).',
      screen: 'store', system: null, systemNote: 'Plan is optional.',
    },
    {
      id: 'd3', phase: 'Setup', title: 'Two minutes',
      feels: 'Pleasantly surprised.',
      does: 'Sets alerts to himself first, with a friend as backup.',
      sees: 'The setup wizard.',
      screen: 'setup', system: 'IDLE', systemNote: 'Escalation: Daniel, then his friend.',
    },
    {
      id: 'd4', phase: 'First week', title: 'Back in four minutes',
      feels: 'Unbothered.',
      does: 'Steps out to take a call mid-stir-fry and is back in four minutes.',
      sees: 'Nothing. No alert, because he came back before five minutes.',
      screen: 'dashboard', system: 'UNATTENDED_HOT', systemNote: 'Counting quietly; back before the 5-minute mark.',
      sim: { scenario: '03-walked-away-back-4min', from: 500, to: 900 },
    },
    {
      id: 'd5', phase: 'First real alert', title: 'Oil on high, doorbell',
      feels: 'Startled, then glad.',
      does: 'Heats oil on high and answers the door. The oil climbs past 230 °C, so StillHot waits only 2 minutes before chiming.',
      sees: '“Your stove is still hot” on his phone at the door.',
      screen: 'push-self', system: 'LOCAL_ALERT', systemNote: 'Very high heat shortens the wait (estimate: 230 °C, 2 min).',
      sim: { scenario: '15-fast-heating-oil', from: 100, to: 620 },
    },
    {
      id: 'd6', phase: 'Resolution', title: 'Back in thirty seconds',
      feels: 'Relieved.',
      does: 'Walks back and turns the heat down.',
      sees: '“All good: someone is back in your kitchen.”',
      screen: 'resolved', system: 'COOKING_ATTENDED', systemNote: 'Presence resolved it.',
    },
    {
      id: 'd7', phase: 'Trust built', title: 'Leaves home without the doubt',
      feels: 'Peace of mind.',
      does: 'Marks one false alarm while slow-cooking chili on purpose. StillHot still checks again later.',
      sees: '“Marked as a false alarm. Thank you, it helps tune StillHot.”',
      screen: 'falsealarm', system: 'ACKNOWLEDGED', systemNote: 'False alarm feedback is stored as labelled data; re-checks after 30 min.',
      sim: { scenario: '16-false-alarm-feedback', from: 600, to: 1000 },
    },
  ],
};

export const FAILURE_PATHS: FailurePath[] = [
  {
    id: 'false-alarm',
    title: 'False alarm',
    whatHappens: 'Dad is slow-cooking on purpose while he gardens. Amina gets a message she didn’t need.',
    recovery: [
      'One tap, “False alarm”, stops the kitchen chime and the rest of the ladder.',
      'The label and the readings around it are saved to tune thresholds (the data advantage).',
      'Safety first: StillHot still checks again after 30 minutes if it stays hot with no one around.',
      'The weekly summary counts false alarms, so patterns are visible, not annoying.',
    ],
    screen: 'falsealarm',
    system: 'ACKNOWLEDGED',
    sim: { scenario: '16-false-alarm-feedback', from: 600, to: 1000 },
  },
  {
    id: 'missed-alert',
    title: 'Missed alert',
    whatHappens: 'A small shiny pan on a back burner, outside the sensor’s view, reads too cool. The stove stays on and no alert comes.',
    recovery: [
      'Setup checks the aim and shows a signal meter, so the view covers the burners actually used.',
      '“Report a problem” on any timeline entry labels a miss, which feeds threshold tuning.',
      'Copy never promises everything is caught: StillHot is a reminder, not a safety device.',
      'Honest roadmap: a wider-view sensor option is listed, not claimed.',
    ],
    screen: 'missed',
    system: 'COOKING_ATTENDED',
  },
  {
    id: 'offline',
    title: 'Device offline',
    whatHappens: 'The home router drops out in the middle of an alert.',
    recovery: [
      'The kitchen chime keeps working: it doesn’t need the internet.',
      'Family messages are held on the device and sent the moment Wi-Fi returns, marked “delivered late”.',
      'If a device goes silent during an alert, the backend tells everyone right away: “We lost contact…”.',
      'Offline for 30 minutes (not during an alert)? A calm, non-urgent notice, outside quiet hours.',
    ],
    screen: 'offline',
    system: 'FAMILY_ALERT',
    sim: { scenario: '11-wifi-loss-during-alert', from: 600, to: 1250 },
  },
  {
    id: 'battery-low',
    title: 'Battery low',
    whatHappens: 'A power cut drains the backup battery that keeps StillHot alive when the outlet is off.',
    recovery: [
      'One non-urgent message to the first person on the list, at most once a day.',
      'Never during their quiet hours: it waits until morning.',
      'The timeline notes it; the swap needs no tools.',
    ],
    screen: 'battery',
    system: null,
  },
  {
    id: 'unplugged',
    title: 'The parent unplugs it',
    whatHappens: 'Dad unplugs StillHot to use the outlet for the kettle.',
    recovery: [
      'The backup battery keeps it running and it reports “unplugged”.',
      'Family get a gentle note, “Ask Dad to plug it back in when convenient”, never a scolding.',
      'If it switches off completely, the family app shows it offline, so no one assumes it’s watching.',
      'The consent conversation covers this: unplugging is allowed, and visible.',
    ],
    screen: 'unplugged',
    system: 'OFFLINE',
  },
];
