import assert from "node:assert/strict";
import { test } from "node:test";
import { HALF_HOUR, type Forecast } from "../src/shared/forecast.ts";
import { finishOf, makePlan, mean, timeOf, type Plan } from "../src/shared/plan.ts";
import { PAST_NOW, pastForecast } from "./past.ts";

const at = (text: string) => Date.parse(text);
const forecast = (start: string, values: number[]): Forecast => ({ collectedAt: at(start), start: at(start), values });
const times = (plan: Plan) => plan.allowed.map((s) => new Date(timeOf(plan, s)).toISOString().slice(5, 16));

test("finds the cleanest daytime stretch long enough for the job", () => {
  const plan = makePlan(pastForecast(9), PAST_NOW, 4, true);
  assert.equal(timeOf(plan, plan.best!), at("2026-11-24T11:30Z"));
  assert.ok(plan.allowed.every((s) => mean(plan, s) >= mean(plan, plan.best!)));
});

test("takes the earliest of equally clean times", () => {
  assert.equal(makePlan(forecast("2026-12-19T10:00Z", [90, 50, 50, 50]), at("2026-12-19T10:00Z"), 1, true).best, 1);
});

test("leaves out half hours that have passed", () => {
  const plan = makePlan(forecast("2026-12-19T10:00Z", [10, 80, 90, 70]), at("2026-12-19T10:45Z"), 1, true);
  assert.deepEqual(plan.values, [80, 90, 70]);
  assert.equal(plan.start, at("2026-12-19T10:30Z"));
  assert.equal(plan.best, 2);
});

test("does not misread a forecast when the visitor's clock is slow", () => {
  const latest = forecast("2026-12-19T15:30Z", [90, 80, 70]);
  const plan = makePlan(latest, at("2026-12-19T15:29Z"), 1, true);
  assert.deepEqual([plan.start, plan.values], [latest.start, latest.values]);
});

test("has nothing to offer without a forecast, or once it has run out", () => {
  const now = at("2026-12-19T20:00Z");
  for (const none of [null, forecast("2026-12-19T15:00Z", [180, 190])]) {
    const plan = makePlan(none, now, 1, false);
    assert.deepEqual([plan.values, plan.best, plan.flat], [[], null, false]);
  }
});

test("has no best time when the job is longer than the forecast", () => {
  assert.equal(makePlan(forecast("2026-12-19T15:00Z", [180, 190]), at("2026-12-19T15:00Z"), 3, false).best, null);
});

test("keeps daytime jobs between 7am and 11pm, to the half hour", () => {
  const plan = makePlan(forecast("2026-12-19T20:00Z", Array(30).fill(100)), at("2026-12-19T20:00Z"), 4, true);
  assert.deepEqual(times(plan), ["12-19T20:00", "12-19T20:30", "12-19T21:00", "12-20T07:00", "12-20T07:30", "12-20T08:00", "12-20T08:30", "12-20T09:00"]);
});

test("does not start a daytime job now if the minutes already gone would push it past 11pm", () => {
  const start = "2026-12-19T21:00Z";
  assert.deepEqual(makePlan(forecast(start, Array(4).fill(100)), at(start), 4, true).allowed, [0]);
  const late = makePlan(forecast(start, Array(4).fill(100)), at("2026-12-19T21:10Z"), 4, true);
  assert.deepEqual(late.allowed, []);
  assert.equal(finishOf(late, 0), 5);
});

test("follows UK daytime on the nights the clocks change", () => {
  const firstMorning = (start: string) => times(makePlan(forecast(start, Array(30).fill(100)), at(start), 4, true))[0];
  assert.equal(firstMorning("2027-03-27T23:00Z"), "03-28T06:00");
  assert.equal(firstMorning("2026-10-24T22:00Z"), "10-25T07:00");
});

test("is flat only if carbon never rises above 20 g", () => {
  const flat = (values: number[]) => makePlan(forecast("2026-12-19T10:00Z", values), at("2026-12-19T10:00Z"), 1, true).flat;
  assert.equal(flat([0, 20, 5]), true);
  assert.equal(flat([0, 21, 5]), false);
  assert.equal(makePlan(pastForecast(1), PAST_NOW, 4, true).flat, true);
});

test("counts half hours from the one we are in", () => {
  const plan = makePlan(forecast("2026-12-19T10:00Z", [1, 2, 3]), at("2026-12-19T10:20Z"), 2, true);
  assert.equal(timeOf(plan, 2), at("2026-12-19T10:00Z") + 2 * HALF_HOUR);
  assert.equal(finishOf(plan, 1), 3);
});

test("looks for the most wind and solar in a backup, and never calls it flat", () => {
  const start = Date.parse("2026-12-19T10:00Z");
  const plan = makePlan({ collectedAt: start, start, values: [5, 9, 20, 20, 8], backup: true }, start, 2, true);
  assert.deepEqual([plan.best, plan.flat, plan.backup], [2, false, true]);
});
