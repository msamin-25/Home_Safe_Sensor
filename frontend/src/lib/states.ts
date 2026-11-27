import type { BadgeTone, IconName, Pill } from '@/components/ui';
import type { State } from '@/detection/detector';

export interface StateInfo {
  label: string;
  description: string;
  icon: IconName;
  tone: BadgeTone;
  pill: Pill;
  /** Escalation level 0..4, used for the heat ramp only. */
  heat: 0 | 1 | 2 | 3 | 4;
}

/** Plain-language presentation of every detector state (icon + label + colour). */
export const STATE_INFO: Record<State, StateInfo> = {
  IDLE: { label: 'Idle', description: 'The stove is cool.', icon: 'checkCircle', tone: 'ok', pill: 'idle', heat: 0 },
  HEATING: { label: 'Heating up', description: "The stove just got warm. StillHot checks it's really cooking.", icon: 'waves', tone: 'heat-1', pill: 'cooking', heat: 1 },
  COOKING_ATTENDED: { label: "Cooking, someone's here", description: 'Hot, and someone was in the kitchen recently.', icon: 'pot', tone: 'heat-1', pill: 'cooking', heat: 1 },
  UNATTENDED_HOT: { label: 'Hot, no one seen', description: 'No movement for a little while. StillHot is counting quietly.', icon: 'personAway', tone: 'heat-2', pill: 'cooking', heat: 2 },
  LOCAL_ALERT: { label: 'Chiming in the kitchen', description: 'No one around for 5 minutes. A gentle chime plays in the kitchen.', icon: 'chime', tone: 'heat-3', pill: 'attention', heat: 3 },
  FAMILY_ALERT: { label: 'Family told', description: 'Still no one. Family phones are told, one step at a time.', icon: 'phone', tone: 'heat-4', pill: 'attention', heat: 4 },
  ACKNOWLEDGED: { label: "Someone's on it", description: 'A family member acknowledged. StillHot checks again later if nothing changes.', icon: 'check', tone: 'primary', pill: 'attention', heat: 3 },
  COOLING: { label: 'Cooling down', description: 'The temperature is falling steadily. No alert needed.', icon: 'cooling', tone: 'info', pill: 'idle', heat: 0 },
  SENSOR_FAULT: { label: 'Sensor needs a check', description: "StillHot can't read the stove. The family has been told.", icon: 'sensor', tone: 'info', pill: 'check', heat: 0 },
  OFFLINE: { label: 'Offline', description: 'No internet right now. The kitchen chime still works.', icon: 'wifiOff', tone: 'slate', pill: 'offline', heat: 0 },
};

export const NEXT_STEP_LABEL: Record<string, string> = {
  local_alert_start: 'Chime in the kitchen',
  notify_primary: 'Tell Amina',
  notify_all: 'Tell everyone on the list',
  notify_sms: 'Send SMS backup',
  rearm: 'Check again',
};
