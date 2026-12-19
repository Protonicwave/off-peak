import { HALF_HOUR, type Forecast } from "./forecast.ts";
import { dayNumber, ukHour } from "./times.ts";

/** At or below this many g per kWh all the way through, no time is worth waiting for. */
const FLAT_LIMIT = 20;

/** Half hours are numbered from 0, the one we are in now. */
export interface Plan {
  now: number;
  /** When half hour 0 began. */
  start: number;
  values: number[];
  /** How many half hours the job takes. */
  slots: number;
  /** Every half hour the job could start in. */
  allowed: number[];
  best: number | null;
  flat: boolean;
  /** Whether the values are wind and solar power, so that more is cleaner. */
  backup: boolean;
}

export function makePlan(forecast: Forecast | null, clock: number, slots: number, daytime: boolean): Plan {
  // A visitor's clock can be slow, but the forecast they hold has already been collected.
  const now = Math.max(clock, forecast?.collectedAt ?? 0);
  const start = Math.floor(now / HALF_HOUR) * HALF_HOUR;
  const values = forecast ? forecast.values.slice((start - forecast.start) / HALF_HOUR) : [];
  const backup = forecast?.backup ?? false;
  const flat = !backup && values.length > 0 && Math.max(...values) <= FLAT_LIMIT;
  const plan: Plan = { now, start, values, slots, allowed: [], best: null, flat, backup };

  for (let s = 0; s + slots <= values.length; s += 1) {
    if (!daytime || !runsAtNight(plan, s)) plan.allowed.push(s);
  }
  for (const s of plan.allowed) {
    if (plan.best === null || cleaner(plan, s, plan.best)) plan.best = s;
  }
  return plan;
}

/** The best start on each day that has one, in order. */
export function bestByDay(plan: Plan): number[] {
  const days = new Map<number, number>();
  for (const s of plan.allowed) {
    const day = dayNumber(timeOf(plan, s));
    const best = days.get(day);
    if (best === undefined || cleaner(plan, s, best)) days.set(day, s);
  }
  return [...days.values()];
}

const cleaner = (plan: Plan, a: number, b: number) =>
  plan.backup ? mean(plan, a) > mean(plan, b) : mean(plan, a) < mean(plan, b);

export const timeOf = (plan: Plan, i: number) => plan.start + i * HALF_HOUR;

/** The half hour by which a job is over. One started now, part of the way through a half hour, needs one more. */
export const finishOf = ({ now, start, slots }: Plan, s: number) => s + slots + (s === 0 && now > start ? 1 : 0);

/** Average carbon, or wind and solar power, over a job started in half hour s. */
export const mean = ({ values, slots }: Plan, s: number) =>
  values.slice(s, s + slots).reduce((a, b) => a + b, 0) / slots;

export function isNight(time: number): boolean {
  const hour = ukHour(time);
  return hour < 7 || hour >= 23;
}

function runsAtNight(plan: Plan, s: number): boolean {
  for (let i = s; i < finishOf(plan, s); i += 1) {
    if (isNight(timeOf(plan, i))) return true;
  }
  return false;
}
