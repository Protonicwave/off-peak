import { readFileSync } from "node:fs";
import type { Forecast } from "../src/shared/forecast.ts";

const file = JSON.parse(readFileSync(new URL("past-forecast.json", import.meta.url), "utf8"));

/** 2:30pm on 23 November 2026, a moment with a full 48 hours of real figures after it. */
export const PAST_NOW: number = Date.parse(file.start);

export const pastForecast = (region: 1 | 9 | 13): Forecast => ({
  collectedAt: PAST_NOW,
  start: PAST_NOW,
  values: file.regions[region],
});
