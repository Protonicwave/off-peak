import type { Forecast } from "./forecast.ts";
import { makePlan, mean, timeOf, type Plan } from "./plan.ts";

/** What Off-Peak suggested at 6pm for a 2 hour daytime wash, and how it turned out across Great Britain. */
export interface Evening {
  /** 6pm in UK time. */
  at: number;
  backup: boolean;
  /** Null if Off-Peak had no answer. The last three are grams of CO2 per kWh, averaged over the wash. */
  result: { start: number; suggested: number; sixPm: number; best: number } | null;
}

const WASH = 4;

export const planFor = (forecast: Forecast, at: number): Plan => makePlan(forecast, at, WASH, true);

/** Judges a plan by what happened in each of its half hours. */
export function judge(plan: Plan & { best: number }, actual: number[]): Evening["result"] {
  const truth = planFor({ collectedAt: plan.start, start: plan.start, values: actual }, plan.start);
  return {
    start: timeOf(plan, plan.best),
    suggested: mean(truth, plan.best),
    sixPm: mean(truth, 0),
    best: mean(truth, truth.best!),
  };
}
