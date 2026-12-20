import assert from "node:assert/strict";
import { test } from "node:test";
import { HALF_HOUR } from "../src/shared/forecast.ts";
import { makePlan } from "../src/shared/plan.ts";
import { against, answer, article, comparison, dayNote, facts, gain, notice, onlyStart, record, saving, timesNow } from "../src/shared/wording.ts";
import { PAST_NOW, pastForecast } from "./past.ts";

const EM = "the East Midlands";
const starting = (text: string, values: number[]) => ({ collectedAt: Date.parse(text), start: Date.parse(text), values });

test("gives the best time, the finish and the saving", () => {
  assert.deepEqual(answer(makePlan(pastForecast(9), PAST_NOW, 4, true), EM, "wash", true), {
    headline: "Start at 11:30am tomorrow",
    sentence: "Done by 1:30pm, with 51% less carbon than starting now.",
  });
});

test("sums up any start against starting now", () => {
  const plan = makePlan(pastForecast(9), PAST_NOW, 4, true);
  assert.deepEqual([0, 42].map((s) => saving(plan, s)), ["", "51% less"]);
  const forecast = starting("2026-12-19T15:00Z", [1000, 999, 1100]);
  assert.deepEqual([1, 2].map((s) => saving(makePlan(forecast, forecast.start, 1, true), s)), ["about the same", "10% more"]);
});

test("says on each day's button what its best start is worth", () => {
  const note = (values: number[], s: number, backup?: true) => {
    const forecast = { ...starting("2026-12-19T15:00Z", values), ...(backup && { backup }) };
    return dayNote(makePlan(forecast, forecast.start, 1, true), s);
  };
  assert.equal(note([200, 100], 1), "50% less");
  assert.equal(note([200, 100], 0), "No waiting");
  assert.equal(note([2, 1], 1), "Very clean");
  assert.equal(note([8000, 9000, 8500], 1, true), "Cleanest");
  assert.equal(note([8000, 9000, 8500], 2, true), "Less clean");
});

test("puts the right word before a length", () => {
  assert.deepEqual([1, 2, 16, 17, 22, 24].map(article), ["a", "a", "an", "an", "an", "a"]);
});

test("names the finishing day when it differs from the starting day", () => {
  const forecast = starting("2026-12-19T22:30Z", [300, 100, 100, 100, 100, 300]);
  const { sentence } = answer(makePlan(forecast, forecast.start, 4, false), EM, "car", false);
  assert.equal(sentence, "Done by 1am tomorrow, with 33% less carbon than starting now.");
});

test("says to start now, and allows for the minutes already gone", () => {
  const forecast = starting("2026-12-19T15:00Z", [100, 100, 200, 300, 300, 300]);
  const words = (minutes: number, daytime: boolean) =>
    answer(makePlan(forecast, forecast.start + minutes * 60_000, 3, daytime), "London", "dry", daytime);
  assert.deepEqual(words(0, true), {
    headline: "Start now",
    sentence: "Done by 4:30pm. No later daytime start in this forecast is cleaner.",
  });
  assert.equal(words(10, false).sentence, "Done by 5pm. No later start in this forecast is cleaner.");
});

test("says any time is fine when carbon stays very low", () => {
  assert.deepEqual(answer(makePlan(pastForecast(1), PAST_NOW, 4, true), "North Scotland", "wash", true), {
    headline: "Any time is fine",
    sentence: "Electricity in North Scotland is forecast to stay very clean until 2:30pm on Wednesday, so there is nothing to gain by waiting.",
  });
});

test("suggests what would help when no slot is long enough", () => {
  const sentence = (start: string, count: number, daytime: boolean) => {
    const forecast = starting(start, Array(count).fill(100));
    const { headline, sentence } = answer(makePlan(forecast, forecast.start, 4, daytime), EM, "other", daytime);
    assert.equal(headline, "No slot is long enough");
    return sentence;
  };
  assert.equal(sentence("2026-12-19T16:30Z", 3, false), "The forecast reaches 6pm today, which leaves no room for a 2 hour job. Try a shorter one.");
  assert.equal(sentence("2026-12-19T16:30Z", 3, true), "The forecast reaches 6pm today, which leaves no daytime room for a 2 hour job. Try a shorter one.");
  assert.equal(sentence("2026-12-19T22:00Z", 8, true), "The forecast reaches 2am tomorrow, which leaves no daytime room for a 2 hour job. Try a shorter one, or allow the night.");
});

test("admits when there is no forecast", () => {
  const plan = makePlan(null, PAST_NOW, 4, true);
  assert.equal(answer(plan, EM, "wash", true).headline, "No forecast at the moment");
  assert.equal(notice(plan, pastForecast(9)), null);
});

test("compares a time being tried with starting now", () => {
  const plan = makePlan(pastForecast(9), PAST_NOW + 60_000, 4, false);
  assert.deepEqual(comparison(plan, 0), { when: "Starting now", result: "done by 5pm." });
  assert.deepEqual(comparison(plan, 42), { when: "11:30am tomorrow", result: "51% less carbon than starting now, done by 1:30pm." });
  assert.equal(comparison(plan, 72).result, "64% less carbon than starting now, done by 4:30am.");
});

test("says why only one start fits", () => {
  const words = (slots: number, daytime: boolean) => {
    const forecast = starting("2026-12-19T16:00Z", Array(slots).fill(200));
    return onlyStart(makePlan(forecast, forecast.start, slots, daytime), daytime);
  };
  assert.equal(words(4, true), "This is the only daytime start that fits before the forecast ends at 6pm today. Try a shorter job, or check back later.");
  assert.equal(words(1, false), "This is the only start that fits before the forecast ends at 4:30pm today. Check back later.");
});

test("never divides by zero carbon", () => {
  const result = (values: number[], tried: number) => {
    const forecast = starting("2026-12-19T10:00Z", values);
    return comparison(makePlan(forecast, forecast.start, 1, false), tried).result;
  };
  assert.equal(result([0, 90, 0], 1), "more carbon than starting now, done by 11am.");
  assert.equal(result([0, 90, 0], 2), "about the same carbon as starting now, done by 11:30am.");
  assert.equal(result([0, 9, 0], 1), "just as clean, done by 11am.");
});

test("warns about short and old forecasts only", () => {
  const full = pastForecast(9);
  const warning = (forecast: typeof full, age: number) => notice(makePlan(forecast, PAST_NOW + age * HALF_HOUR, 4, true), forecast);
  assert.equal(warning(full, 0), null);
  assert.equal(warning(full, 3), null);
  assert.equal(warning({ ...full, values: full.values.slice(0, 7) }, 0), "The forecast only reaches 6pm today. A cleaner time may appear when the rest arrives.");
  assert.equal(warning(full, 19), "This forecast is 9 hours old. The source has not sent a usable one since, so Off-Peak is using the last good one and will keep trying.");
});

test("says when the forecast was collected and how far it reaches", () => {
  const forecast = { ...pastForecast(9), collectedAt: PAST_NOW + 7 * 60_000 };
  assert.equal(
    facts(makePlan(forecast, PAST_NOW + 48 * HALF_HOUR, 4, true), forecast),
    "Forecast collected at 2:37pm yesterday. It reaches 2:30pm tomorrow.",
  );
});

test("goes by wind and solar in a backup, without claiming a carbon saving", () => {
  const forecast = { ...starting("2026-12-19T10:00Z", [9000, 9010, 12_000, 8000]), backup: true as const };
  const plan = makePlan(forecast, forecast.start, 1, true);
  const sentence = (daytime: boolean) => answer(plan, EM, "other", daytime).sentence;
  assert.equal(sentence(true), "Done by 11:30am, with 33% more wind and solar than starting now.");
  assert.equal(sentence(false), sentence(true));
  assert.equal(saving(plan, 2), "");
  assert.equal(comparison(plan, 1).result, "about the same wind and solar as starting now, done by 11am.");
  assert.equal(comparison(plan, 2).result, "33% more wind and solar than starting now, done by 11:30am.");
  assert.equal(comparison(plan, 3).result, "11% less wind and solar than starting now, done by midday.");
  assert.match(notice(plan, forecast)!, /^This is a rougher guide than usual\. .* whole of Great Britain\.$/);
});

test("adds up the accuracy record, misses included", () => {
  const evening = (suggested: number, best: number) => ({ at: 0, backup: false, result: { start: 0, sixPm: 200, suggested, best } });
  const none = { at: 0, backup: false, result: null };
  assert.deepEqual(record([]), []);
  assert.deepEqual(record([none]), ["Off-Peak had no answer on 1 evening."]);
  assert.deepEqual(record([evening(100, 80)]), [
    "Over 1 evening, the suggested start had 50% less carbon than starting at 6pm.",
    "The cleanest start possible had 60% less carbon than starting at 6pm.",
    "The suggestion was never worse than starting at 6pm.",
  ]);
  assert.deepEqual(record([evening(100, 80), none, evening(220, 200), none]), [
    "Over 2 evenings, the suggested start had 20% less carbon than starting at 6pm.",
    "The cleanest start possible had 30% less carbon than starting at 6pm.",
    "The suggestion was worse than starting at 6pm on 1 evening.",
    "Off-Peak had no answer on 2 evenings.",
  ]);
  assert.deepEqual([against(200, 100), against(200, 220), against(200, 200)], ["50% less", "10% more", "about the same"]);
});

test("puts a figure on the marker for every start that can be compared", () => {
  const plan = makePlan(pastForecast(9), PAST_NOW, 4, true);
  assert.deepEqual([0, 42].map((s) => gain(plan, s)), ["", "51% less carbon"]);
  assert.equal(gain(makePlan(pastForecast(1), PAST_NOW, 4, true), 42), "");
  const windy = (values: number[], s: number) => {
    const forecast = { ...starting("2026-12-19T10:00Z", values), backup: true as const };
    return gain(makePlan(forecast, forecast.start, 1, true), s);
  };
  const values = [5000, 17_500, 10_000, 9700, 5010, 4000];
  assert.deepEqual(values.map((_, s) => windy(values, s)), [
    "",
    "3.5 times the wind and solar of now",
    "2 times the wind and solar of now",
    "94% more wind and solar",
    "about the same wind and solar",
    "20% less wind and solar",
  ]);
  assert.deepEqual([1, 2].map((s) => windy([0, 5000, 0], s)), ["more wind and solar", "about the same wind and solar"]);
});

test("has no multiple to give when there is no wind or solar now", () => {
  const forecast = { ...starting("2026-12-19T10:00Z", [0, 5000]), backup: true as const };
  assert.equal(timesNow(makePlan(forecast, forecast.start, 1, true), 1), "");
});
