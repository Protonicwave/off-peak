import assert from "node:assert/strict";
import { test } from "node:test";
import { calendarFile } from "../src/shared/calendar.ts";

test("puts the job in a calendar with an alert as it starts", () => {
  const file = calendarFile("wash", Date.parse("2026-07-01T11:30Z"), 3, Date.parse("2026-06-30T17:10Z"));
  const lines = file.split("\r\n");
  for (const line of [
    "DTSTAMP:20260630T171000Z",
    "DTSTART:20260701T113000Z",
    "DTEND:20260701T130000Z",
    "SUMMARY:Start the wash",
    "DESCRIPTION:Forecasts change\\, so check Off-Peak again before then.",
    "TRIGGER:PT0M",
  ]) assert.ok(lines.includes(line), line);
  assert.equal(lines.at(-1), "");
});
