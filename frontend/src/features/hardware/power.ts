/**
 * Power budget (estimates, to be measured on real hardware).
 * USB is the normal supply; 2×AAA alkaline cells are a backup for power cuts
 * or when the device is unplugged. On battery the firmware deep-sleeps while
 * the stove is cold and stays awake (Wi-Fi modem-sleep) while it's hot.
 */
export interface PowerInputs {
  idleCheckS: number; // IR check interval while cold (battery mode)
  heartbeatMin: number; // Wi-Fi check-in interval while idle
  cookingHoursPerDay: number;
  batteryMah: number; // 2×AAA alkaline, usable capacity at ~3 V
}

export const CURRENTS_MA = {
  deepSleep: 0.01,
  pir: 0.015,
  irRead: 20, // for IR_READ_S
  wifiReport: 100, // for WIFI_REPORT_S
  awakeHot: 25, // sampling every 10 s, Wi-Fi modem sleep
  usbAlwaysOn: 22, // USB mode: always connected
} as const;
export const IR_READ_S = 0.05;
export const WIFI_REPORT_S = 2;
export const BOOST_EFFICIENCY = 0.85;

export const DEFAULT_POWER: PowerInputs = { idleCheckS: 60, heartbeatMin: 15, cookingHoursPerDay: 1.5, batteryMah: 1000 };

export interface PowerResult {
  idleAvgMa: number;
  hotAvgMa: number;
  dailyAvgMa: number;
  batteryDays: number;
  hotHoursOnBattery: number;
  usbWatts: number;
  usbKwhPerYear: number;
}

export function powerBudget(p: PowerInputs): PowerResult {
  const c = CURRENTS_MA;
  const idleAvgMa = c.deepSleep + c.pir + (c.irRead * IR_READ_S) / p.idleCheckS + (c.wifiReport * WIFI_REPORT_S) / (p.heartbeatMin * 60);
  const hotAvgMa = c.awakeHot + c.pir;
  const cook = Math.max(0, Math.min(24, p.cookingHoursPerDay));
  const dailyAvgMa = (hotAvgMa * cook + idleAvgMa * (24 - cook)) / 24;
  const usableMah = (p.batteryMah * 3.0 * BOOST_EFFICIENCY) / 3.3;
  const usbWatts = 5 * (c.usbAlwaysOn / 1000);
  return {
    idleAvgMa,
    hotAvgMa,
    dailyAvgMa,
    batteryDays: usableMah / (dailyAvgMa * 24),
    hotHoursOnBattery: usableMah / hotAvgMa,
    usbWatts,
    usbKwhPerYear: (usbWatts * 8760) / 1000,
  };
}
