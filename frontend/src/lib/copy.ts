/**
 * Notification copy for the offline demo. Mirrors backend/app/services/text.py
 * so the simulator's phone reads exactly like the real thing.
 * Rules (ADR 0009): calm, specific, a next action; never "f-word", "e-word" or "g-word".
 */
import { minutesText, possessive } from './format';

export interface PhoneMessage {
  title: string;
  body: string;
}

export function notifyText(step: string, parent: string, opts: { hotS?: number | null; absentS?: number | null; by?: string; late?: boolean } = {}): PhoneMessage {
  const p = possessive(parent);
  const late = opts.late ? ' (Delivered late: the device was offline.)' : '';
  switch (step) {
    case 'primary':
      return {
        title: `${p} stove is still hot`,
        body: `${p} stove has been hot for ${minutesText(opts.hotS)} and no one's been in the kitchen for ${minutesText(opts.absentS)}. Can you check in?${late}`,
      };
    case 'all':
      return { title: `Still no one in ${p} kitchen`, body: `${p} stove has been hot for ${minutesText(opts.hotS)} with no one in the kitchen. Can someone call ${parent} or a neighbour?${late}` };
    case 'sms':
      return { title: 'StillHot text message', body: `StillHot: ${p} stove has been hot for ${minutesText(opts.hotS)} with no one in the kitchen. Open the app to respond.${late}` };
    case 'resolved': {
      const reason = opts.by === 'button' ? `${parent} pressed “I'm here”` : opts.by === 'cooling' ? `${p} stove is cooling down` : `someone is back in ${p} kitchen`;
      return { title: 'All good', body: `All good: ${reason}. No action needed.` };
    }
    case 'fault':
      return { title: `${p} StillHot needs a check`, body: `${p} StillHot can't read the stove right now. When you next visit or call, check that nothing is covering it.` };
    case 'fault_urgent':
      return { title: `StillHot lost sight of ${p} stove`, body: `${p} stove was hot with no one around, and then StillHot lost its reading. Please call ${parent} to check in.` };
    default:
      return { title: 'StillHot', body: step };
  }
}
