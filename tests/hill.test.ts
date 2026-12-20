import assert from "node:assert/strict";
import { test } from "node:test";
import type { Forecast } from "../src/shared/forecast.ts";
import { heights, labels, nights, outline, topBehind, topOver, windowStart } from "../src/shared/hill.ts";
import { bestByDay, makePlan } from "../src/shared/plan.ts";
import { PAST_NOW, pastForecast } from "./past.ts";

const planFor = (start: string, values: number[], slots = 1, extra: Partial<Forecast> = {}) => {
  const time = Date.parse(start);
  return makePlan({ collectedAt: time, start: time, values, ...extra }, time, slots, false);
};
const past = makePlan(pastForecast(9), PAST_NOW, 4, true);

test("finds the best start on each day, on either forecast", () => {
  assert.deepEqual(bestByDay(past), [13, 42, 90]);
  assert.deepEqual(bestByDay(planFor("2026-12-19T23:00Z", [5, 9, 8, 7], 1, { backup: true })), [1, 2]);
  assert.deepEqual(bestByDay(planFor("2026-12-19T23:00Z", [5, 9, 8, 7])), [0, 3]);
});

test("makes the cleanest half hour the highest, on either forecast", () => {
  assert.deepEqual(heights(planFor("2026-12-19T10:00Z", [300, 200, 100])), [10, 55, 100]);
  assert.deepEqual(heights(planFor("2026-12-19T10:00Z", [0, 5000, 10_000], 1, { backup: true })), [10, 55, 100]);
});

test("draws a forecast that never changes as level ground", () => {
  assert.deepEqual(heights(planFor("2026-12-19T10:00Z", [300, 300])), [10, 10]);
  assert.deepEqual(heights(planFor("2026-12-19T10:00Z", [0, 0])), [100, 100]);
});

test("curves through every half hour without going past it", () => {
  assert.equal(outline([50]), "M0.00,50.00C0.17,50.00 0.33,50.00 0.50,50.00C0.67,50.00 0.83,50.00 1.00,50.00V100H0Z");
  const tops = heights(past);
  const points = [...outline(tops).matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]) => [Number(x), 100 - Number(y)] as const);
  for (const [x, y] of points) {
    const near = tops.slice(Math.max(0, Math.floor(x - 0.51)), Math.ceil(x + 0.51));
    assert.ok(y >= Math.min(...near) - 0.01 && y <= Math.max(...near) + 0.01, `${x}, ${y}`);
  }
});

test("finds the highest point over a job, edges included", () => {
  assert.equal(topOver([10, 20, 30, 10], 1, 2), 30);
  assert.equal(topOver([90, 20, 30, 10], 1, 1), 55);
  assert.equal(topOver([40], 0, 1), 40);
});

test("finds the highest point behind a job's label, which is wider than a short job", () => {
  const tops = [...Array(20).fill(10), 80, ...Array(20).fill(10)];
  assert.deepEqual([0, 14, 35].map((s) => topBehind(tops, s, 2)), [10, 80, 10]);
  assert.equal(topBehind(tops, 2, 24), 80);
});

test("groups the night into stretches", () => {
  assert.deepEqual(nights(past), [[17, 33], [65, 81]]);
});

test("shows a phone the whole of the chosen day, or as much as the forecast has", () => {
  assert.deepEqual([0, 13, 42, 90].map((s) => windowStart(past, s)), [0, 0, 19, 48]);
  const short = planFor("2026-12-19T10:00Z", Array(40).fill(100));
  assert.equal(windowStart(short, 30), 0);
});

test("moves a phone's view on when a job runs past midnight", () => {
  const plan = planFor("2026-12-19T00:00Z", Array(96).fill(100), 24);
  assert.equal(windowStart(plan, 46), 22);
});

test("labels now, each new day and each midday", () => {
  assert.deepEqual(labels(past), [{ i: 0, text: "Now" }, { i: 19, text: "Tomorrow" }, { i: 43, text: "midday" }, { i: 67, text: "Wednesday" }]);
  assert.deepEqual(labels(makePlan(null, PAST_NOW, 4, true)), []);
});

test("drops a label that has no room", () => {
  const texts = (start: string) => labels(planFor(start, Array(48).fill(100))).map(({ text }) => text);
  assert.deepEqual(texts("2026-12-19T22:00Z"), ["Tomorrow", "midday"]);
  assert.deepEqual(texts("2026-12-19T10:00Z"), ["Now", "Tomorrow"]);
});

test("looks further behind a longer label", () => {
  const tops = [...Array(20).fill(10), 80, ...Array(20).fill(10)];
  assert.deepEqual([9, 16].map((reach) => topBehind(tops, 6, 2, reach)), [10, 80]);
});
