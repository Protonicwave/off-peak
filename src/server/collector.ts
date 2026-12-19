import type { Source } from "./source.ts";
import type { Store } from "./store.ts";

const AFTER_SUCCESS = 30 * 60 * 1000;
const AFTER_FAILURE = 5 * 60 * 1000;

/**
 * Stores whatever usable forecasts the source has. Says whether it got them all.
 * A failure stores nothing, so the last good forecast stays the latest.
 */
export async function collect(source: Source, store: Store, now: number): Promise<boolean> {
  const results = await Promise.allSettled([
    source.national(now).then((forecast) => store.saveForecast("national", forecast)),
    source.regional(now).then((forecasts) =>
      Promise.all([...forecasts].map(([region, forecast]) => store.saveForecast(region, forecast)))),
  ]);
  const failures = results.filter((result) => result.status === "rejected");
  for (const { reason } of failures) console.error("Collection failed:", reason);
  return failures.length === 0;
}

/** Collects now, then again and again, sooner after a failure. */
export async function collectOnSchedule(run: () => Promise<boolean>): Promise<void> {
  const succeeded = await run();
  setTimeout(() => collectOnSchedule(run), succeeded ? AFTER_SUCCESS : AFTER_FAILURE);
}
