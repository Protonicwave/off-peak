import assert from "node:assert/strict";
import { test } from "node:test";
import { createApi } from "../src/server/api.ts";
import { fakeSource } from "./fake-source.ts";
import { pastForecast } from "./past.ts";
import { testStore } from "./test-store.ts";

test("serves the latest forecast for a region", async (t) => {
  const { source } = await fakeSource(t);
  const { store } = await testStore(t);
  const api = createApi(source, store);
  assert.equal((await api.request("/api/forecasts/9")).status, 503);
  await store.saveForecast(9, pastForecast(9));
  assert.deepEqual(await (await api.request("/api/forecasts/9")).json(), pastForecast(9));
  assert.equal((await api.request("/api/forecasts/15")).status, 404);
});

test("asks the source about each postcode once, so that known ones work when it is down", async (t) => {
  t.mock.method(console, "error", () => {});
  const { fake, source } = await fakeSource(t);
  const { store } = await testStore(t);
  const api = createApi(source, store);
  const lookUp = async (postcode: string) => {
    const response = await api.request(`/api/postcodes/${postcode}`);
    return [response.status, (await response.json()).region];
  };
  fake.answer(200, () => ({ data: [{ regionid: 9 }] }));
  assert.deepEqual(await lookUp("ng7%202rd"), [200, 9]);
  fake.answer(503, () => ({}));
  assert.deepEqual(await lookUp("NG7"), [200, 9]);
  assert.deepEqual(await lookUp("LE1"), [503, undefined]);
  fake.answer(400, () => ({}));
  assert.deepEqual(await lookUp("BT1"), [404, undefined]);
  assert.deepEqual(await lookUp("hello"), [404, undefined]);
  assert.deepEqual(fake.requests, ["/regional/postcode/NG7", "/regional/postcode/LE1", "/regional/postcode/BT1"]);
});

test("serves the backup when the region's forecast runs short, and the accuracy record", async (t) => {
  const { source } = await fakeSource(t);
  const { store } = await testStore(t);
  const api = createApi(source, store);
  const backup = { ...pastForecast(1), values: [12_000] };
  await store.saveForecast("backup", backup);
  assert.deepEqual(await (await api.request("/api/forecasts/9")).json(), { ...backup, backup: true });
  assert.deepEqual(await (await api.request("/api/evenings")).json(), []);
  const evening = { at: backup.start, backup: true, result: null };
  await store.saveEvening(evening);
  assert.deepEqual(await (await api.request("/api/evenings")).json(), [evening]);
});

test("serves the last day's outcomes", async (t) => {
  const { source } = await fakeSource(t);
  const { store } = await testStore(t);
  const outcomes = [{ at: 0, forecast: 114, actual: 68 }];
  await store.saveOutcomes(outcomes);
  assert.deepEqual(await (await createApi(source, store).request("/api/outcomes")).json(), outcomes);
});
