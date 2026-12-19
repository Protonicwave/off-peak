import assert from "node:assert/strict";
import { test } from "node:test";
import { collect, collectOnSchedule } from "../src/server/collector.ts";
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
