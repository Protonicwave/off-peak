import assert from "node:assert/strict";
import { test } from "node:test";
import { collect, collectOnSchedule } from "../src/server/collector.ts";
import { HALF_HOUR } from "../src/shared/forecast.ts";
import { fakeSource, national, NOW } from "./fake-source.ts";
import { testStore } from "./test-store.ts";

const MINUTE = 60_000;

test("keeps the last good forecast through every kind of failure, then recovers", async (t) => {
  t.mock.method(console, "error", () => {});
  const { fake, source } = await fakeSource(t);
  const { store } = await testStore(t);
  const latest = async () => (await store.latestForecast(9))?.collectedAt;

  fake.healthy(96);
  assert.equal(await collect(source, store, NOW), true);

  fake.answer(503, () => ({}));
  assert.equal(await collect(source, store, NOW + 1), false);
  fake.answer(200, () => ({ data: [] }));
  assert.equal(await collect(source, store, NOW + 2), false);
  fake.handle = (_, response) => response.end("<html>");
  assert.equal(await collect(source, store, NOW + 3), false);
  fake.handle = (request) => request.socket.destroy();
  assert.equal(await collect(source, store, NOW + 4), false);
  assert.equal(await latest(), NOW);

  fake.healthy(96);
  assert.equal(await collect(source, store, NOW + 5), true);
  assert.equal(await latest(), NOW + 5);
});

test("gives up on a source that does not answer", async (t) => {
  t.mock.method(console, "error", () => {});
  const timeout = t.mock.method(AbortSignal, "timeout", () => AbortSignal.abort(new Error("Too slow")));
  const { source } = await fakeSource(t);
  const { store } = await testStore(t);
  assert.equal(await collect(source, store, NOW), false);
  assert.deepEqual(timeout.mock.calls[0]!.arguments, [10_000]);
});

test("stores the half that worked", async (t) => {
  t.mock.method(console, "error", () => {});
  const { fake, source } = await fakeSource(t);
  const { store } = await testStore(t);
  fake.answer(200, () => national(4));
  assert.equal(await collect(source, store, NOW), false);
  assert.equal((await store.latestForecast("national"))?.values.length, 4);
  assert.equal(await store.latestForecast(9), null);
});

test("waits 30 minutes after a success and 5 after a failure", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const results = [true, false, true];
  let runs = 0;
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  await collectOnSchedule(async () => results[runs++]!);
  const after = async (minutes: number) => {
    t.mock.timers.tick(minutes * MINUTE);
    await settle();
    return runs;
  };
  assert.deepEqual([await after(29), await after(1), await after(4), await after(1)], [1, 2, 2, 3]);
});

test("keeps a short forecast but counts it as a failure, in case the source has stopped updating it", async (t) => {
  const error = t.mock.method(console, "error", () => {});
  const { fake, source } = await fakeSource(t);
  const { store } = await testStore(t);
  fake.healthy(84);
  assert.equal(await collect(source, store, NOW), true);
  fake.healthy(83);
  assert.equal(await collect(source, store, NOW + 1), false);
  assert.match(String(error.mock.calls[0]!.arguments[1]), /only 83 half hours/);
  assert.equal((await store.latestForecast("national"))?.collectedAt, NOW + 1);
});

test("judges each evening once its forecast has run its course, and owns up to evenings with no answer", async (t) => {
  t.mock.method(console, "error", () => {});
  const { fake, source } = await fakeSource(t);
  const { store } = await testStore(t);
  const DAY = 48 * HALF_HOUR;
  const sixPm = Date.parse("2026-12-19T18:00Z");
  const forecast = (at: number, values: number[]) => ({ collectedAt: at - MINUTE, start: at, values });
  // Ends as the first evening begins, so there is nothing to suggest.
  await store.saveForecast("national", forecast(sixPm - HALF_HOUR, [200]));
  await store.saveForecast("national", forecast(sixPm + DAY, [300, 300, 200, 200, 200, 200]));
  await store.saveForecast("backup", forecast(sixPm + 2 * DAY, [9000, 9000, 9000, 9000, 9500]));

  let actual: (number | null)[] = [];
  const answerFrom = (at: number) => fake.answer(200, () => ({
    data: actual.map((value, i) => ({ from: `${new Date(at + i * HALF_HOUR).toISOString().slice(0, 16)}Z`, intensity: { forecast: 1, actual: value } })),
  }));
  const none = { at: sixPm, backup: false, result: null };
  answerFrom(sixPm + DAY);
  await collect(source, store, sixPm + DAY + 5 * HALF_HOUR);
  assert.deepEqual(await store.evenings(), [none]);

  actual = [100, 200, 300, 400, 500, null];
  await collect(source, store, sixPm + DAY + 6 * HALF_HOUR);
  assert.deepEqual(await store.evenings(), [none]);

  actual = [100, 200, 300, 400, 500, 600];
  await collect(source, store, sixPm + DAY + 7 * HALF_HOUR);
  const second = {
    at: sixPm + DAY,
    backup: false,
    result: { start: sixPm + DAY + 2 * HALF_HOUR, suggested: 450, sixPm: 250, best: 250 },
  };
  assert.deepEqual(await store.evenings(), [second, none]);

  actual = [400, 300, 200, 100, 0];
  answerFrom(sixPm + 2 * DAY);
  await collect(source, store, sixPm + 2 * DAY + 5 * HALF_HOUR);
  const third = {
    at: sixPm + 2 * DAY,
    backup: true,
    result: { start: sixPm + 2 * DAY + HALF_HOUR, suggested: 150, sixPm: 250, best: 150 },
  };
  assert.deepEqual(await store.evenings(), [third, second, none]);
});

test("keeps the last outcomes while the source is down", async (t) => {
  t.mock.method(console, "error", () => {});
  const { fake, source } = await fakeSource(t);
  const { store } = await testStore(t);
  const at = Date.parse("2026-12-19T14:30Z");
  fake.answer(200, () => ({ data: [{ from: "2026-12-19T14:30Z", intensity: { forecast: 141, actual: 187 } }] }));
  await collect(source, store, NOW);
  fake.answer(503, () => ({}));
  await collect(source, store, NOW + 1);
  assert.deepEqual(await store.outcomes(), [{ at, forecast: 141, actual: 187 }]);
});
