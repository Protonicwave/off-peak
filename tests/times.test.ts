import assert from "node:assert/strict";
import { test } from "node:test";
import { clock, dayName, dayLabel, duration } from "../src/shared/times.ts";

const at = (text: string) => Date.parse(text);

test("writes times in GOV.UK style and in UK time", () => {
  const cases = {
    "2026-12-19T11:30Z": "11:30am",
    "2026-12-19T00:00Z": "midnight",
    "2026-12-19T00:30Z": "12:30am",
    "2026-12-19T12:00Z": "midday",
    "2026-12-19T12:30Z": "12:30pm",
    "2026-12-19T15:07Z": "3:07pm",
    "2026-07-01T11:00Z": "midday",
    "2026-07-01T17:00Z": "6pm",
  };
  for (const [time, words] of Object.entries(cases)) assert.equal(clock(at(time)), words);
});

test("jumps from 12:30am to 2am when the clocks go forward", () => {
  assert.deepEqual(["2027-03-28T00:30Z", "2027-03-28T01:00Z"].map((time) => clock(at(time))), ["12:30am", "2am"]);
});

test("tells the repeated hour apart when the clocks go back", () => {
  const times = ["2026-10-25T00:00Z", "2026-10-25T00:30Z", "2026-10-25T01:00Z", "2026-10-25T01:30Z", "2026-10-25T02:00Z"];
  assert.deepEqual(times.map((time) => clock(at(time))), ["1am BST", "1:30am BST", "1am GMT", "1:30am GMT", "2am"]);
});

test("names days by the UK calendar", () => {
  const now = at("2026-12-19T15:00Z");
  const cases = {
    "2026-12-19T23:30Z": "today",
    "2026-12-20T00:00Z": "tomorrow",
    "2026-12-18T23:30Z": "yesterday",
    "2026-12-21T09:00Z": "on Monday",
    "2026-12-01T09:00Z": "on 1 December",
  };
  for (const [time, words] of Object.entries(cases)) assert.equal(dayName(at(time), now), words);
  assert.deepEqual([now, at("2026-12-20T00:00Z"), at("2026-12-21T09:00Z")].map((time) => dayLabel(time, now)), ["Today", "Tomorrow", "Monday"]);
});

test("names days correctly across days of 25 and 23 hours", () => {
  assert.equal(dayName(at("2026-10-25T23:30Z"), at("2026-10-24T23:30Z")), "today");
  assert.equal(dayName(at("2026-10-26T00:00Z"), at("2026-10-24T23:30Z")), "tomorrow");
  assert.equal(dayName(at("2027-03-28T23:00Z"), at("2027-03-28T00:00Z")), "tomorrow");
});

test("says how long a job takes", () => {
  assert.deepEqual([1, 2, 3, 4, 24].map(duration), ["30 minutes", "1 hour", "1½ hours", "2 hours", "12 hours"]);
});
