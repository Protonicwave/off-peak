import { labels } from "./hill.ts";
import type { Plan } from "./plan.ts";

/** Round numbers from 0 up to at least the most shown, with no more than five gaps between them. */
export function steps(most: number): number[] {
  const size = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((gap) => most / gap <= 5)!;
  return Array.from({ length: Math.ceil(most / size) + 1 }, (_, i) => i * size);
}

/** A line through points on a chart that is 100 units tall, as an SVG path. */
export const trace = (points: [number, number][], top: number) =>
  `M${points.map(([x, y]) => `${x},${(100 - (y / top) * 100).toFixed(2)}`).join("L")}`;

/** The area between two sets of percentages, level across each half hour, as an SVG path. */
export function band(low: number[], high: number[]): string {
  const edge = (values: number[]) => values.flatMap((value, i): [number, number][] => [[i, value], [i + 1, value]]);
  return `${trace([...edge(high), ...edge(low).reverse()], 100)}Z`;
}

/** Now and each new day, where a chart as narrow as a phone has room to name them. */
export function dayMarks(plan: Plan): { i: number; text: string }[] {
  const { length } = plan.values;
  return labels(plan)
    .filter(({ text }) => text !== "midday")
    .filter(({ i }, at, all) => (all[at + 1]?.i ?? length) - i >= length / 5);
}
