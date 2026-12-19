import assert from "node:assert/strict";
import { test } from "node:test";
import { createStore } from "../src/server/store.ts";
import { pastForecast } from "./past.ts";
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
