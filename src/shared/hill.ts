import { isNight, timeOf, type Plan } from "./plan.ts";
import { clock, dayLabel, dayNumber } from "./times.ts";

/** A phone shows this many half hours at a time. */
export const WINDOW = 48;
/** On a phone, the name of a day takes up to this many half hours. */
export const LABEL_WIDTH = 12;
/** The same for "Now" and "midday". */
const SHORT_LABEL_WIDTH = 7;
/** The dirtiest half hour still stands this high, as a percentage of the cleanest. */
const FOOT = 10;

/** How high the hill stands at each half hour, as a percentage. Higher is always cleaner, in a backup too. */
export function heights({ values, backup }: Plan): number[] {
  const most = Math.max(200, ...values);
  const clean = values.map((value) => (backup ? value : most - value));
  const cleanest = Math.max(...clean) || 1;
  return clean.map((value) => FOOT + (value / cleanest) * (100 - FOOT));
}

/** The hill as an SVG path, one unit wide for each half hour and 100 units tall. The curve never goes past its points. */
export function outline(tops: number[]): string {
  const first = tops[0]!;
  const last = tops.at(-1)!;
  const points = [[0, first], ...tops.map((top, i) => [i + 0.5, top]), [tops.length, last]] as [number, number][];
  const slopes = points.slice(1).map(([x, y], i) => (y - points[i]![1]) / (x - points[i]![0]));
  // The ends are level. Elsewhere, a point that turns the curve is level too, which is what keeps it from overshooting.
  const leans = points.map((_, i) => {
    const [before = 0, after = 0] = [slopes[i - 1], slopes[i]];
    return before * after > 0 ? (2 * before * after) / (before + after) : 0;
  });
  const at = (x: number, y: number) => `${x.toFixed(2)},${(100 - y).toFixed(2)}`;
  const curves = points.slice(1).map(([x, y], i) => {
    const [fromX, fromY] = points[i]!;
    const third = (x - fromX) / 3;
    return `C${at(fromX + third, fromY + leans[i]! * third)} ${at(x - third, y - leans[i + 1]! * third)} ${at(x, y)}`;
  });
  return `M${at(0, first)}${curves.join("")}V100H0Z`;
}

/** The highest the hill gets over a job started in half hour s, whose edges lie halfway to its neighbours. */
export function topOver(tops: number[], s: number, slots: number): number {
  const edge = (i: number) => ((tops[i - 1] ?? 0) + (tops[i] ?? 0)) / 2;
  return Math.max(...tops.slice(s, s + slots), edge(s), edge(s + slots));
}

/** The highest the hill gets behind the label of a job started in half hour s, which is centred on the job and reaches this far each way. */
export function topBehind(tops: number[], s: number, slots: number, label = LABEL_WIDTH * 0.75): number {
  const middle = s + Math.floor(slots / 2);
  const reach = Math.max(label, slots / 2);
  return Math.max(...tops.slice(Math.max(0, Math.floor(middle - reach)), Math.ceil(middle + reach)));
}

/** Each stretch of night, from its first half hour up to the one after its last. */
export function nights(plan: Plan): [number, number][] {
  const found: [number, number][] = [];
  plan.values.forEach((_, i) => {
    if (!isNight(timeOf(plan, i))) return;
    const last = found.at(-1);
    if (last?.[1] === i) last[1] = i + 1;
    else found.push([i, i + 1]);
  });
  return found;
}

/** Where a phone's view starts so that it shows the day of half hour s, and all of a job started then. */
export function windowStart(plan: Plan, s: number): number {
  const day = dayNumber(timeOf(plan, s));
  let midnight = s;
  while (midnight > 0 && dayNumber(timeOf(plan, midnight - 1)) === day) midnight -= 1;
  return Math.max(0, Math.min(Math.max(midnight, s + plan.slots - WINDOW), plan.values.length - WINDOW));
}

/** What is written along the foot of the hill: now, each new day and each midday, where there is room. */
export function labels(plan: Plan): { i: number; text: string }[] {
  const found = plan.values.flatMap((_, i) => {
    const time = timeOf(plan, i);
    const name = clock(time);
    if (name === "midnight") return { i, text: dayLabel(time, plan.now) };
    if (i === 0) return { i, text: "Now" };
    return name === "midday" ? { i, text: name } : [];
  });
  const [now, next] = found;
  if (now && next && next.i < SHORT_LABEL_WIDTH) found.splice(next.text === "midday" ? 1 : 0, 1);
  return found.filter(({ i }) => i === 0 || i + LABEL_WIDTH <= plan.values.length);
}
