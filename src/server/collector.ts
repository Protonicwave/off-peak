import { judge, planFor } from "../shared/evening.ts";
import { HALF_HOUR } from "../shared/forecast.ts";
import { timeOf } from "../shared/plan.ts";
import { ukHour } from "../shared/times.ts";
import type { Source } from "./source.ts";
import type { Store } from "./store.ts";

const AFTER_SUCCESS = 30 * 60 * 1000;
const AFTER_FAILURE = 5 * 60 * 1000;
/** The source is asked for 96 half hours. One that has stopped updating falls below this after about six hours. */
const EXPECTED = 84;
/** How long to go on looking for what happened after an evening. */
const WEEK = 7 * 48 * HALF_HOUR;

/**
 * Stores whatever usable forecasts the sources have and the last day's outcomes, and judges past forecasts. Says whether all of that worked.
 * A failure stores nothing, so the last good forecast stays the latest. A short forecast is stored, but is still a failure.
 */
export async function collect(source: Source, store: Store, now: number): Promise<boolean> {
  const results = await Promise.allSettled([
    source.national(now).then(async (forecast) => {
      await store.saveForecast("national", forecast);
      const { length } = forecast.values;
      if (length < EXPECTED) throw new Error(`The forecast covers only ${length} half hours, so the source may have stopped updating it`);
    }),
    source.regional(now).then((forecasts) =>
      Promise.all([...forecasts].map(([region, forecast]) => store.saveForecast(region, forecast)))),
    source.windAndSolar(now).then((forecast) => store.saveForecast("backup", forecast)),
    source.outcomes(now).then(store.saveOutcomes),
    judgeEvenings(source, store, now),
  ]);
  const failures = results.filter((result) => result.status === "rejected");
  for (const { reason } of failures) console.error("Collection failed:", reason);
  return failures.length === 0;
}

/** Adds to the accuracy record each recent evening whose forecast has run its course. */
async function judgeEvenings(source: Source, store: Store, now: number): Promise<void> {
  const judged = new Set((await store.evenings()).map(({ at }) => at));
  for (let at = Math.floor(now / HALF_HOUR) * HALF_HOUR; at > now - WEEK; at -= HALF_HOUR) {
    if (ukHour(at) !== 18 || new Date(at).getUTCMinutes() !== 0 || judged.has(at)) continue;
    const forecast = await store.usableForecast("national", at);
    // Off-Peak was not running yet.
    if (!forecast) continue;
    const backup = forecast.backup ?? false;
    const plan = planFor(forecast, at);
    const { best } = plan;
    if (best === null) {
      await store.saveEvening({ at, backup, result: null });
      continue;
    }
    const end = timeOf(plan, plan.values.length);
    const actual = end <= now ? await source.actual(at, end) : null;
    if (actual) await store.saveEvening({ at, backup, result: judge({ ...plan, best }, actual) });
  }
}

/** Collects now, then again and again, sooner after a failure. */
export async function collectOnSchedule(run: () => Promise<boolean>): Promise<void> {
  const succeeded = await run();
  setTimeout(() => collectOnSchedule(run), succeeded ? AFTER_SUCCESS : AFTER_FAILURE);
}
