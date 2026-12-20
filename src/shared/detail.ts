import { FUELS, HALF_HOUR, type Forecast, type Mix, type Outcome } from "./forecast.ts";
import { mean, timeOf, type Plan } from "./plan.ts";
import { clock, dayName } from "./times.ts";
import { saving, timesNow } from "./wording.ts";

/** A value of the plan as a professional would expect it: GW in a backup, otherwise grams. */
export const figure = (plan: Plan, value: number) => (plan.backup ? (value / 1000).toFixed(1) : String(Math.round(value)));

/** The fuel mix of the plan's own half hours, or null if the forecast came without one. */
export function mixFor(plan: Plan, { mix, start }: Forecast): Mix | null {
  if (!mix) return null;
  const passed = (plan.start - start) / HALF_HOUR;
  return Object.fromEntries(FUELS.map((fuel) => [fuel, mix[fuel].slice(passed)])) as Mix;
}

/** The fuels as the chart stacks them, from the bottom. The smallest are added to imports. */
export function layersOf({ gas, biomass, nuclear, imports, coal, hydro, other, solar, wind }: Mix) {
  return [
    { name: "Gas", share: gas },
    { name: "Biomass", share: biomass },
    { name: "Nuclear", share: nuclear },
    { name: "Imports and other", share: imports.map((value, i) => value + coal[i]! + hydro[i]! + other[i]!) },
    { name: "Solar", share: solar },
    { name: "Wind", share: wind },
  ];
}

const moment = (plan: Plan, i: number) => (i === 0 ? "now" : `${clock(timeOf(plan, i))} ${dayName(timeOf(plan, i), plan.now)}`);

/** The average over a job started now, at the best time and at the time being tried. */
export function averages(plan: Plan, tried: number | null): { name: string; value: string; againstNow: string }[] {
  const row = (name: string, start: number) => ({
    name,
    value: figure(plan, mean(plan, start)),
    againstNow: plan.backup && start > 0 ? timesNow(plan, start) : saving(plan, start),
  });
  const rows = [row("Starting now", 0)];
  if (plan.best && !plan.flat) rows.push(row(`Best, ${moment(plan, plan.best)}`, plan.best));
  if (tried) rows.push(row(`Your pick, ${moment(plan, tried)}`, tried));
  return rows;
}

/** The whole forecast in three figures. */
export function extremes(plan: Plan): { name: string; value: string }[] {
  const { values } = plan;
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return [
    { name: "Average", value: figure(plan, values.reduce((a, b) => a + b) / values.length) },
    { name: `Lowest, ${moment(plan, values.indexOf(low))}`, value: figure(plan, low) },
    { name: `Highest, ${moment(plan, values.indexOf(high))}`, value: figure(plan, high) },
  ];
}

/** How far out the forecast was on average, in grams. */
export const typicalMiss = (outcomes: Outcome[]) =>
  Math.round(outcomes.reduce((sum, { forecast, actual }) => sum + Math.abs(forecast - actual), 0) / outcomes.length);

/** Every half hour as a spreadsheet can read it, in UTC. */
export function csv(plan: Plan, mix: Mix | null): string {
  const stamp = (i: number) => `${new Date(timeOf(plan, i)).toISOString().slice(0, 16)}Z`;
  const fuels = mix ? Object.entries(mix) : [];
  return [
    ["from_utc", "to_utc", plan.backup ? "wind_and_solar_mw" : "carbon_g_per_kwh", ...fuels.map(([fuel]) => `${fuel}_percent`)],
    ...plan.values.map((value, i) => [stamp(i), stamp(i + 1), value, ...fuels.map(([, share]) => share[i])]),
  ].map((row) => row.join(",")).join("\r\n");
}
