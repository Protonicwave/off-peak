import assert from "node:assert/strict";
import { test } from "node:test";
import { HALF_HOUR } from "../src/shared/forecast.ts";
import { fakeSource, national, NOW, periods, regional, windAndSolar } from "./fake-source.ts";

const START = Date.parse("2026-12-19T15:00Z");

test("reads national and regional forecasts", async (t) => {
  const { fake, source } = await fakeSource(t);
  fake.healthy(2);
  assert.deepEqual(await source.national(NOW), { collectedAt: NOW, start: START, values: [130, 130] });
  const regions = await source.regional(NOW);
  assert.equal(regions.size, 14);
  assert.deepEqual(regions.get(9), { collectedAt: NOW, start: START, values: [108, 108] });
  assert.deepEqual(fake.requests, ["/intensity/2026-12-19T15:10Z/fw48h", "/regional/intensity/2026-12-19T15:10Z/fw48h"]);
});

test("turns down forecasts it cannot trust", async (t) => {
  const { fake, source } = await fakeSource(t);
  const [first, second, third] = national(3).data;
  const odd: [unknown, RegExp][] = [
    [{}, /no forecast/],
    [{ data: [] }, /no forecast/],
    [{ data: [first, third] }, /gap/],
    [{ data: [second, third] }, /present/],
    [{ data: [{ ...first, from: "2026-12-19T14:30Z" }] }, /present/],
    [{ data: [{ ...first, from: "soon" }] }, /invalid/i],
    [{ data: periods(1, { intensity: { forecast: null } }) }, /invalid/i],
    [{ data: periods(1, { intensity: { forecast: -5 } }) }, /too_small/],
  ];
  for (const [body, reason] of odd) {
    fake.answer(200, () => body);
    await assert.rejects(source.national(NOW), reason);
  }
  fake.answer(500, () => ({}));
  await assert.rejects(source.national(NOW), /answered 500/);
});

test("turns down a regional forecast with a region missing", async (t) => {
  const { fake, source } = await fakeSource(t);
  fake.answer(200, () => ({ data: regional(2).data.map((period) => ({ ...period, regions: [] })) }));
  await assert.rejects(source.regional(NOW), /leaves out region 1/);
});

test("finds the region of a postcode", async (t) => {
  const { fake, source } = await fakeSource(t);
  fake.answer(200, () => ({ data: [{ regionid: 9 }] }));
  assert.equal(await source.regionOf("NG7"), 9);
  assert.deepEqual(fake.requests, ["/regional/postcode/NG7"]);
  fake.answer(400, () => ({}));
  assert.equal(await source.regionOf("BT1"), null);
  fake.answer(200, () => ({ data: [{ regionid: 18 }] }));
  await assert.rejects(source.regionOf("NG7"), /invalid/i);
  fake.answer(502, () => ({}));
  await assert.rejects(source.regionOf("NG7"), /answered 502/);
});

test("asks about central London districts with the letter the source needs", async (t) => {
  const { fake, source } = await fakeSource(t);
  fake.answer(200, () => ({ data: [{ regionid: 13 }] }));
  for (const outward of ["SW1", "W1", "WC2", "EC4", "SW1P", "SW11", "E1"]) assert.equal(await source.regionOf(outward), 13);
  assert.deepEqual(fake.requests, ["SW1A", "W1A", "WC2A", "EC4A", "SW1P", "SW11", "E1"].map((asked) => `/regional/postcode/${asked}`));
});

test("adds up wind and solar from the present onwards, as far as all three kinds go", async (t) => {
  const { fake, source } = await fakeSource(t);
  const { data } = windAndSolar(3);
  const past = data.filter(({ startTime }) => startTime === "2026-12-19T15:00Z").map((row) => ({ ...row, startTime: "2026-12-19T14:30Z" }));
  fake.answer(200, () => ({ data: [...data.slice(1), ...past] }));
  assert.deepEqual(await source.windAndSolar(NOW), { collectedAt: NOW, start: START, values: [12_000, 12_100] });
  assert.deepEqual(fake.requests, ["/forecast/generation/wind-and-solar/day-ahead?from=2026-12-19&to=2026-12-21&processType=day%20ahead&format=json"]);
  fake.answer(200, () => ({ data: past }));
  await assert.rejects(source.windAndSolar(NOW), /no forecast/);
});

test("says what happened only when every half hour is known", async (t) => {
  const { fake, source } = await fakeSource(t);
  const period = (from: string, actual: number | null) => ({ from, intensity: { forecast: 1, actual } });
  // The source starts its answer one half hour early.
  const before = period("2026-12-19T14:30Z", 90);
  const first = period("2026-12-19T15:00Z", 173);
  const end = START + 2 * HALF_HOUR;
  fake.answer(200, () => ({ data: [before, first, period("2026-12-19T15:30Z", 177), period("2026-12-19T16:00Z", 184)] }));
  assert.deepEqual(await source.actual(START, end), [173, 177]);
  assert.deepEqual(fake.requests, ["/intensity/2026-12-19T15:00Z/2026-12-19T16:00Z"]);
  fake.answer(200, () => ({ data: [before, first, period("2026-12-19T15:30Z", null)] }));
  assert.equal(await source.actual(START, end), null);
});
