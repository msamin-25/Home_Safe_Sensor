# User journeys

> Generated from `frontend/src/features/journeys/data.ts` (`npm run gen:docs`). All people are fictional; no quotes are real testimonials and no statistics are invented.

Interactive version, with live simulator clips: `/journeys` in the web app.

## Amina's journey

| # | Phase | Moment | Feels | Does | Sees | System |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Trigger | The near miss | Uneasy, and guilty for not being there. | Gets a call at work from Lena, Dad’s neighbour: the hallway smelled of burnt soup. Dad was fine, and embarrassed. | A missed call from Lena in the middle of a meeting. | No StillHot yet. |
| 2 | Purchase | Looking for something that isn’t a camera | Wary of anything that feels like spying on Dad. | Rules out cameras (Dad says no) and stove shut-off kits (gas stove, needs an installer). Chooses StillHot: stick-on, no camera, no app for Dad. | A product page that says plainly what StillHot is not. | Device $50 CAD, one-time (directional price). |
| 3 | Setup | Sunday visit, five minutes | Relieved it was quick, and that Dad agreed. | Talks it through with Dad first and records his agreement. Sticks it under the hood, scans the code, invites her brother Omar. | The mounting guide turning green: “Aimed at the burners”. | IDLE: Claimed, mounted at 65 cm, test message received by Amina and Omar. |
| 4 | First week | Quiet is good | Reassured, and not tempted to check all the time. | Nothing. On Monday she reads the weekly summary over coffee. | “A calm week in Dad’s kitchen: 11 cooking sessions, all with Dad in the kitchen.” | COOKING_ATTENDED: Hot, and Dad is moving around: StillHot stays silent. (sim: `02-simmer-while-present`) |
| 5 | First real alert | Tuesday, 5:20 pm | A jolt. But the message is calm and tells her what to do. | Dad left for the pharmacy with soup on the stove. Five minutes later the kitchen chimed; three minutes after that her phone buzzed. She taps “I’m calling”. | “Dad’s stove has been hot for 13 minutes and no one’s been in the kitchen for 8 minutes. Can you check in?” | FAMILY_ALERT: Ladder: chime at T+0, Amina at T+3 min, everyone at T+5 min. (sim: `04-walked-away-and-left`) |
| 6 | Resolution | Lena has a key | Relief, and grateful for the plan B. | Dad doesn’t pick up, so she calls Lena, who walks over and turns off the burner. Omar already saw “Amina is calling Dad” and didn’t pile on. | “All good: someone is back in Dad’s kitchen. No action needed.” | COOLING: Presence resolved the alert; cooling confirmed; everyone told it’s over. (sim: `04-walked-away-and-left`) |
| 7 | Trust built | A routine, not a worry | Trust, because it doesn’t cry wolf. | Adds Lena to the list with quiet hours (10 pm to 8 am). Talks with Dad about the evening: it wasn’t a scolding, just a check-in. | A calm dashboard: Idle, and a plain timeline of cooking events. | IDLE: Weeks later: one family alert, two chimes Dad handled himself. |

## Yusuf's journey

| # | Phase | Moment | Feels | Does | Sees | System |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Trigger | Amina brings it up | A bit defensive. He has cooked for 50 years. | Listens as Amina explains: no camera, no microphone, nothing to learn. | Amina, worried, at his kitchen table. | Consent comes first, in person. |
| 2 | Purchase | Saying yes, on his terms | Respected. It’s his decision. | Asks that it not beep at him all day. Agrees once he hears it only chimes if he’s been gone a while, and that he can unplug it. | Amina recording his agreement in the family app. | Agreement recorded: what it senses, who is told, how to unplug. |
| 3 | Setup | Nothing to learn | Indifferent, which is the point. | Nothing. Amina sticks it above the stove. It’s plugged in, with a backup battery. | A small puck with one big button: “I’m here”. | IDLE: No app and no new routine for the parent. |
| 4 | First week | Forgets it’s there | Normal. | Cooks as usual. When he’s at the stove, StillHot is silent. | Nothing at all. | COOKING_ATTENDED: Turning the burner off is recognised as cooling: no alert even when he leaves. (sim: `01-normal-cooking`) |
| 5 | First real alert | A gentle chime | Mildly surprised, not scared. | Sat down with the paper while a stew simmered. After five minutes with no movement, a soft chime from the kitchen. He walks in and presses the button. | A blinking light and a soft chime. | LOCAL_ALERT: Local chime first; family not told yet (3-minute grace). (sim: `09-pir-dropout`) |
| 6 | Resolution | Nobody was bothered | His dignity intact. | Carries on cooking. No one called. | The light goes back to calm. | COOKING_ATTENDED: Resolved by the button before any family message. The weekly summary says “1 reminder chime, resolved in the kitchen”. |
| 7 | Trust built | On his side | The chime is a helper, not a minder. | Tells Amina he’d rather it chime than have her call every evening to check. | His kitchen, unchanged. | IDLE: Fewer worried calls, more ordinary ones. |

## Grace's journey

| # | Phase | Moment | Feels | Does | Sees | System |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Trigger | No Wi-Fi, no problem? | Ruth: frustrated that everything seems to need internet. | Ruth finds StillHot but her mother has no internet at home. | The cellular option on the product page. | Path for the many older adults without home internet. |
| 2 | Purchase | The alert plan | Ruth: reassured that it’s optional and clearly priced. | Chooses the cellular (LTE-M) version with the alert plan: no router needed, plus text messages for her husband who avoids apps. | A plain monthly price (directional) and what it adds. | Plan adds: cellular, SMS fallback, more recipients. |
| 3 | Setup | Plugged in, it just connects | Grace: curious. Ruth: amazed it didn’t ask for a Wi-Fi password. | On a visit, Ruth sticks it up and plugs it in. The wizard checks cell signal and aim. | The mounting guide and a signal check. | IDLE: Connectivity: cellular. Setup checks coverage first. |
| 4 | First week | Pasta and peace | Ruth: calmer than she expected. | Grace boils pasta and drains it; StillHot sees the burner cooling. | Ruth’s dashboard: “Cellular (alert plan)”, Idle. | COOLING: Pot removed and burner off: cooling, no alert. (sim: `06-boiled-pot-removed`) |
| 5 | First real alert | Turned down, not off | Ruth: concerned, but she has a clear next step. | At 9:30 pm Grace turns the soup to “warm” and goes to bed. StillHot sees it level off, still hot. It chimes, then tells Ruth. She taps “I’m calling”. | “Mom’s stove has been hot for … and no one’s been in the kitchen…” | FAMILY_ALERT: Cooling, then a plateau: not cooling any more, so the alert fires. (sim: `12-overnight-warmer`) |
| 6 | Resolution | The phone wakes her | Grace: a little sheepish. Ruth: relieved. | Grace answers, walks into the kitchen and turns it off. | “All good: someone is back in Mom’s kitchen.” | COOLING: Presence resolved it; the stove cools down. (sim: `12-overnight-warmer`) |
| 7 | Trust built | Coverage where there was none | Ruth: worth the monthly plan. | Adds her husband for text messages. | SMS backup listed under the alert plan. | IDLE: Honest limit: needs cellular coverage in the building, which setup checks. |

## Daniel's journey

| # | Phase | Moment | Feels | Does | Sees | System |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Trigger | Did I turn it off? | Anxious, halfway through a workout. | Drives home to check the stove. It was off. | His own front door, 25 minutes later. | Secondary segment: single homeowners. |
| 2 | Purchase | $50 and done | Pragmatic. | Buys the device. No subscription needed for alerts to his own phone. | The basic tier: one-time device price (directional). | Plan is optional. |
| 3 | Setup | Two minutes | Pleasantly surprised. | Sets alerts to himself first, with a friend as backup. | The setup wizard. | IDLE: Escalation: Daniel, then his friend. |
| 4 | First week | Back in four minutes | Unbothered. | Steps out to take a call mid-stir-fry and is back in four minutes. | Nothing. No alert, because he came back before five minutes. | UNATTENDED_HOT: Counting quietly; back before the 5-minute mark. (sim: `03-walked-away-back-4min`) |
| 5 | First real alert | Oil on high, doorbell | Startled, then glad. | Heats oil on high and answers the door. The oil climbs past 230 °C, so StillHot waits only 2 minutes before chiming. | “Your stove is still hot” on his phone at the door. | LOCAL_ALERT: Very high heat shortens the wait (estimate: 230 °C, 2 min). (sim: `15-fast-heating-oil`) |
| 6 | Resolution | Back in thirty seconds | Relieved. | Walks back and turns the heat down. | “All good: someone is back in your kitchen.” | COOKING_ATTENDED: Presence resolved it. |
| 7 | Trust built | Leaves home without the doubt | Peace of mind. | Marks one false alarm while slow-cooking chili on purpose. StillHot still checks again later. | “Marked as a false alarm. Thank you, it helps tune StillHot.” | ACKNOWLEDGED: False alarm feedback is stored as labelled data; re-checks after 30 min. (sim: `16-false-alarm-feedback`) |

## Failure paths and how the design recovers

### False alarm

**What happens:** Dad is slow-cooking on purpose while he gardens. Amina gets a message she didn’t need.

- One tap, “False alarm”, stops the kitchen chime and the rest of the ladder.
- The label and the readings around it are saved to tune thresholds (the data advantage).
- Safety first: StillHot still checks again after 30 minutes if it stays hot with no one around.
- The weekly summary counts false alarms, so patterns are visible, not annoying.

### Missed alert

**What happens:** A small shiny pan on a back burner, outside the sensor’s view, reads too cool. The stove stays on and no alert comes.

- Setup checks the aim and shows a signal meter, so the view covers the burners actually used.
- “Report a problem” on any timeline entry labels a miss, which feeds threshold tuning.
- Copy never promises everything is caught: StillHot is a reminder, not a safety device.
- Honest roadmap: a wider-view sensor option is listed, not claimed.

### Device offline

**What happens:** The home router drops out in the middle of an alert.

- The kitchen chime keeps working: it doesn’t need the internet.
- Family messages are held on the device and sent the moment Wi-Fi returns, marked “delivered late”.
- If a device goes silent during an alert, the backend tells everyone right away: “We lost contact…”.
- Offline for 30 minutes (not during an alert)? A calm, non-urgent notice, outside quiet hours.

### Battery low

**What happens:** A power cut drains the backup battery that keeps StillHot alive when the outlet is off.

- One non-urgent message to the first person on the list, at most once a day.
- Never during their quiet hours: it waits until morning.
- The timeline notes it; the swap needs no tools.

### The parent unplugs it

**What happens:** Dad unplugs StillHot to use the outlet for the kettle.

- The backup battery keeps it running and it reports “unplugged”.
- Family get a gentle note, “Ask Dad to plug it back in when convenient”, never a scolding.
- If it switches off completely, the family app shows it offline, so no one assumes it’s watching.
- The consent conversation covers this: unplugging is allowed, and visible.
