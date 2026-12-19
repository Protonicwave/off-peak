import assert from "node:assert/strict";
import { test } from "node:test";
import { band, dayMarks, steps, trace } from "../src/shared/chart.ts";
import { averages, csv, extremes, figure, layersOf, mixFor, typicalMiss } from "../src/shared/detail.ts";
import { HALF_HOUR } from "../src/shared/forecast.ts";
import { makePlan } from "../src/shared/plan.ts";
import { PAST_NOW, pastForecast, pastMix } from "./past.ts";

const past = makePlan(pastForecast(9), PAST_NOW, 4, true);
const backup = (values: number[], slots = 1) =>
  makePlan({ collectedAt: PAST_NOW, start: PAST_NOW, values, backup: true }, PAST_NOW, slots, false);

test("averages a job started now, at the best time and at the time being tried", () => {
  assert.deepEqual(averages(past, 50), [
    { name: "Starting now", value: "300", againstNow: "" },
    { name: "Best, 11:30am tomorrow", value: "146", againstNow: "51% less" },
    { name: "Your pick, 3:30pm tomorrow", value: "209", againstNow: "30% less" },
  ]);
  assert.deepEqual(averages(backup([5000, 17_500]), null).at(-1), { name: "Best, 3pm today", value: "17.5", againstNow: "3.5 times" });
});

test("has no best time to average when any time is fine or now is best", () => {
  assert.equal(averages(makePlan(pastForecast(1), PAST_NOW, 4, true), null).length, 1);
  assert.equal(averages(backup([9000, 5000]), null).length, 1);
});

test("sums up the whole forecast, and says when it peaks", () => {
  assert.deepEqual(extremes(past), [
    { name: "Average", value: "182" },
    { name: "Lowest, 2:30am on Wednesday", value: "103" },
    { name: "Highest, 3pm today", value: "301" },
  ]);
  assert.equal(extremes(backup([4000, 9000]))[1]!.name, "Lowest, now");
});

test("gives grams whole and wind and solar in GW", () => {
  assert.equal(figure(past, 146.25), "146");
  assert.equal(figure(backup([4000]), 4549), "4.5");
});

test("keeps the fuel mix in step with the forecast as time passes", () => {
  const forecast = { ...pastForecast(9), mix: pastMix };
  const later = makePlan(forecast, PAST_NOW + 2 * HALF_HOUR, 4, true);
  const mix = mixFor(later, forecast)!;
  assert.equal(mix.gas.length, later.values.length);
  assert.equal(mix.gas[0], pastMix.gas[2]);
  assert.equal(mixFor(past, pastForecast(9)), null);
});

test("stacks every fuel, with the smallest counted among imports", () => {
  const one = { gas: [30], coal: [1], imports: [4], biomass: [10], hydro: [2], nuclear: [8], solar: [5], wind: [37], other: [3] };
  const layers = layersOf(one);
  assert.deepEqual(layers.find(({ name }) => name === "Imports and other")!.share, [10]);
  assert.equal(layers.reduce((sum, { share }) => sum + share[0]!, 0), 100);
});

test("says how far out the forecast was, whichever way it missed", () => {
  assert.equal(typicalMiss([{ at: 0, forecast: 100, actual: 110 }, { at: 1, forecast: 100, actual: 70 }]), 20);
});

test("writes the forecast as a spreadsheet, with the fuel mix if there is one", () => {
  const rows = csv(past, pastMix).split("\r\n");
  assert.equal(rows.length, 97);
  assert.equal(rows[0], "from_utc,to_utc,carbon_g_per_kwh,gas_percent,coal_percent,imports_percent,biomass_percent,hydro_percent,nuclear_percent,solar_percent,wind_percent,other_percent");
  assert.equal(rows[1], "2026-11-23T14:30Z,2026-11-23T15:00Z,300,70.2,0,0.8,19.1,0,3.1,2.4,4.4,0");
  assert.equal(csv(backup([4000]), null), "from_utc,to_utc,wind_and_solar_mw\r\n2026-11-23T14:30Z,2026-11-23T15:00Z,4000");
});

test("marks a chart's scale in a few round numbers", () => {
  assert.deepEqual(steps(301), [0, 100, 200, 300, 400]);
  assert.deepEqual(steps(19.1), [0, 5, 10, 15, 20]);
  assert.deepEqual(steps(100), [0, 20, 40, 60, 80, 100]);
});

test("draws lines and bands from the foot of the chart up", () => {
  assert.equal(trace([[0.5, 0], [1.5, 50], [2.5, 200]], 200), "M0.5,100.00L1.5,75.00L2.5,0.00");
  assert.equal(band([0, 10], [40, 60]), "M0,60.00L1,60.00L1,40.00L2,40.00L2,90.00L1,90.00L1,100.00L0,100.00Z");
});

test("names the days under a chart where they have room", () => {
  const names = (values: number) => dayMarks(makePlan({ ...pastForecast(9), values: Array(values).fill(100) }, PAST_NOW, 4, true)).map(({ text }) => text);
  assert.deepEqual(names(96), ["Tomorrow", "Wednesday"]);
  assert.deepEqual(names(80), ["Now", "Tomorrow"]);
});
