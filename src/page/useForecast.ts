import { useEffect, useState } from "react";
import type { Forecast } from "../shared/forecast.ts";

const REFRESH = 5 * 60 * 1000;
const RETRY = 15 * 1000;

interface Latest {
  region: number;
  /** Null if none has been served since the region was chosen. */
  forecast: Forecast | null;
  now: number;
}

/**
 * Follows a region's forecast and the time, or returns null until the first attempt ends.
 * If a later attempt fails, the forecast already on the page stays.
 */
export function useForecast(region: number): Latest | null {
  const [latest, setLatest] = useState<Latest | null>(null);

  useEffect(() => {
    const stop = new AbortController();
    let timer: number;

    async function refresh() {
      const forecast = await fetchForecast(region, stop.signal);
      if (stop.signal.aborted) return;
      setLatest((before) => ({
        region,
        forecast: forecast ?? (before?.region === region ? before.forecast : null),
        now: Date.now(),
      }));
      timer = window.setTimeout(refresh, forecast ? REFRESH : RETRY);
    }

    refresh();
    return () => {
      stop.abort();
      clearTimeout(timer);
    };
  }, [region]);

  return latest?.region === region ? latest : null;
}

async function fetchForecast(region: number, signal: AbortSignal): Promise<Forecast | null> {
  try {
    const response = await fetch(`/api/forecasts/${region}`, { signal });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}
