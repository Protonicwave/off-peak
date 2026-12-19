import assert from "node:assert/strict";
import { test } from "node:test";
import { HALF_HOUR } from "../src/shared/forecast.ts";
import { createStore } from "../src/server/store.ts";
import { pastForecast, pastMix } from "./past.ts";
import { testStore } from "./test-store.ts";

test("keeps every forecast and returns the latest for each area", async (t) => {
  const { store } = await testStore(t);
  const first = pastForecast(9);
  const second = { ...first, collectedAt: first.collectedAt + 1 };
  await store.saveForecast(9, second);
  await store.saveForecast(9, first);
  await store.saveForecast("national", pastForecast(13));
  assert.deepEqual(await store.latestForecast(9), second);
  assert.deepEqual(await store.latestForecast("national"), pastForecast(13));
  assert.equal(await store.latestForecast(1), null);
});

test("remembers the region of a postcode", async (t) => {
  const { store } = await testStore(t);
  assert.equal(await store.regionOf("NG7"), null);
  await store.saveRegionOf("NG7", 9);
  assert.equal(await store.regionOf("NG7"), 9);
});

test("can be prepared twice, but reports other trouble", async (t) => {
  const { client, store } = await testStore(t);
  await store.prepare();
  await assert.rejects(createStore(client, "not a table name").prepare(), { name: "ValidationException" });
});

test("goes by the backup only when it reaches further than the area's own forecast", async (t) => {
  const { store } = await testStore(t);
  const own = pastForecast(9);
  const end = own.start + own.values.length * HALF_HOUR;
  const backupTo = (slots: number, collectedAt: number) => ({ collectedAt, start: end - HALF_HOUR, values: Array(slots).fill(12_000) });
  assert.equal(await store.usableForecast(9), null);
  await store.saveForecast(9, own);
  assert.deepEqual(await store.usableForecast(9), own);
  await store.saveForecast("backup", backupTo(1, own.collectedAt + 1));
  assert.deepEqual(await store.usableForecast(9), own);
  await store.saveForecast("backup", backupTo(2, own.collectedAt + 2));
  assert.deepEqual(await store.usableForecast(9), { ...backupTo(2, own.collectedAt + 2), backup: true });
  assert.deepEqual(await store.usableForecast(9, own.collectedAt + 1), own);
  assert.equal((await store.usableForecast(1))?.backup, true);
});

test("keeps a forecast's fuel mix, and only the latest outcomes", async (t) => {
  const { store } = await testStore(t);
  const mixed = { ...pastForecast(9), mix: pastMix };
  await store.saveForecast(9, mixed);
  assert.deepEqual(await store.usableForecast(9), mixed);
  assert.deepEqual(await store.outcomes(), []);
  for (const actual of [68, 70]) await store.saveOutcomes([{ at: 0, forecast: 114, actual }]);
  assert.deepEqual(await store.outcomes(), [{ at: 0, forecast: 114, actual: 70 }]);
});
