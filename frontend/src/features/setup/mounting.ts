/**
 * Mounting geometry (side view, centimetres). The sensor sits under the hood
 * ~8 cm from the wall, `height` cm above the cooktop, tilted `tilt`° toward
 * the front. A 35° field of view (MLX90614-class "BCC" optics, ±17.5°) lands
 * on the cooktop as a strip; we measure how much of the burner zone it covers
 * and how much of the view is "wasted" on counter/floor (dilution).
 * Recommended ranges are estimates from this geometry, to be validated.
 */
export const SENSOR_X = 8;
export const HALF_FOV_DEG = 17.5;
export const BURNER_ZONE: [number, number] = [8, 52];
export const COOKTOP_DEPTH = 60;

const rad = (d: number) => (d * Math.PI) / 180;

export interface MountResult {
  x1: number;
  x2: number;
  coverage: number; // 0..1 of the burner zone inside the view
  fill: number; // 0..1 of the view occupied by the burner zone
  score: number; // 0..100 signal quality estimate
  label: 'Weak' | 'OK' | 'Good' | 'Great';
  aimed: boolean;
  advice: string;
}

export function evaluateMount(height: number, tilt: number): MountResult {
  const x1 = SENSOR_X + height * Math.tan(rad(tilt - HALF_FOV_DEG));
  const x2 = SENSOR_X + height * Math.tan(rad(tilt + HALF_FOV_DEG));
  const [z1, z2] = BURNER_ZONE;
  const overlap = Math.max(0, Math.min(x2, z2) - Math.max(x1, z1));
  const coverage = overlap / (z2 - z1);
  const fill = Math.min(1, overlap / Math.max(1, x2 - x1));
  const distance = height < 50 ? 0.6 : height > 80 ? Math.max(0.5, 1 - (height - 80) / 40) : 1;
  const score = Math.round(100 * coverage * (0.55 + 0.45 * fill) * distance);
  const label = score >= 80 ? 'Great' : score >= 65 ? 'Good' : score >= 45 ? 'OK' : 'Weak';
  const aimed = coverage >= 0.8 && height >= 50 && height <= 80;
  let advice = 'Looks good. The sensor can see all your burners.';
  if (height < 50) advice = 'A little too close: steam and heat can reach the sensor. Aim for 55 to 75 cm above the cooktop.';
  else if (height > 80) advice = 'A bit far: the reading gets weaker. Try lower, between 55 and 75 cm.';
  else if (x1 > z1 + 4) advice = 'The back burners are out of view. Tilt the sensor back a little.';
  else if (x2 < z2 - 4) advice = 'The front burners are out of view. Tilt the sensor forward a little.';
  else if (fill < 0.75) advice = 'Much of the view is counter or floor. Tilt toward the burners.';
  return { x1, x2, coverage, fill, score, label, aimed, advice };
}
