import { HALF_HOUR, type Forecast } from "./forecast.ts";
import { finishOf, mean, timeOf, type Plan } from "./plan.ts";
import { clock, dayName, duration } from "./times.ts";

export const JOBS = {
  wash: { button: "Wash", noun: "wash", daytime: true },
  dry: { button: "Dry", noun: "drying load", daytime: true },
  car: { button: "Car charge", noun: "car charge", daytime: false },
  other: { button: "Other", noun: "job", daytime: false },
};
export type Job = keyof typeof JOBS;

/** A forecast normally reaches two days ahead. Below one day, people should be told. */
const SHORT = 48;
/** The collector normally succeeds every 30 minutes. */
const OLD = 4;

interface Answer {
  headline: string;
  sentence: string;
}

export function answer(plan: Plan, place: string, job: Job, daytime: boolean): Answer {
  const { best, values, flat, slots, now } = plan;
  const said = (i: number) => `${clock(timeOf(plan, i))} ${dayName(timeOf(plan, i), now)}`;
  const what = `${duration(slots).replace(/s$/, "")} ${JOBS[job].noun}`;

  if (values.length === 0) {
    return {
      headline: "No forecast at the moment",
      sentence: `Off-Peak has no forecast for ${place} from now on. It will keep trying, so leave this page open or come back later.`,
    };
  }
  if (best === null) {
    return {
      headline: "No slot is long enough",
      sentence: `The forecast reaches ${said(values.length)}, which leaves no ${daytime ? "daytime " : ""}room for a ${what}. Try a shorter one${daytime && values.length >= slots ? ", or allow the night" : ""}.`,
    };
  }
  if (flat) {
    return {
      headline: "Any time is fine",
      sentence: `Electricity in ${place} is forecast to stay very clean until ${said(values.length)}, so there is nothing to gain by waiting.`,
    };
  }
  const finish = timeOf(plan, finishOf(plan, best));
  if (best === 0) {
    return {
      headline: "Start now",
      sentence: `Your ${what} in ${place} would finish by ${clock(finish)}${otherDay(finish, now, now)}. No later ${daytime ? "daytime " : ""}start in this forecast is cleaner.`,
    };
  }
  return {
    headline: `Start at ${said(best)}`,
    sentence: `Your ${what} in ${place} would finish at ${clock(finish)}${otherDay(finish, timeOf(plan, best), now)}, with ${change(mean(plan, 0), mean(plan, best))} starting now.`,
  };
}

/** How much the best time saves over starting now, short enough for the chart. Nothing if it rounds to no saving. */
export function saving(plan: Plan, best: number): string {
  const percent = percentLess(mean(plan, 0), mean(plan, best));
  return percent === 0 ? "" : `${percent}% less`;
}

/** What the page says about a start time the visitor is trying out. */
export function comparison(plan: Plan, tried: number): { when: string; result: string } {
  const { best, flat, now } = plan;
  const start = timeOf(plan, tried);
  const finish = timeOf(plan, finishOf(plan, tried));
  const carbon = flat || best === null ? "just as clean" : `${change(mean(plan, best), mean(plan, tried))} the best time`;
  return {
    when: tried === 0 ? "Starting now" : `Starting at ${clock(start)} ${dayName(start, now)}`,
    result: `${carbon}, finishing ${tried === 0 ? "by" : "at"} ${clock(finish)}${otherDay(finish, start, now)}.`,
  };
}

/** Why the tabs cannot move when the job fits in one place only. */
export function onlyStart(plan: Plan, daytime: boolean): string {
  const end = timeOf(plan, plan.values.length);
  const advice = plan.slots > 1 ? "Try a shorter job, or check back later." : "Check back later.";
  return `This is the only ${daytime ? "daytime " : ""}start that fits before the forecast ends at ${clock(end)} ${dayName(end, plan.now)}. ${advice}`;
}

/** A warning about the forecast, or null if there is nothing wrong with it. */
export function notice(plan: Plan, { collectedAt }: Forecast): string | null {
  const age = Math.floor((plan.now - collectedAt) / HALF_HOUR);
  if (plan.values.length === 0) return null;
  if (age >= OLD) {
    return `This forecast is ${duration(age - (age % 2))} old. The source has not sent a usable one since, so Off-Peak is using the last good one and will keep trying.`;
  }
  if (plan.values.length < SHORT) {
    const end = timeOf(plan, plan.values.length);
    return `The forecast only reaches ${clock(end)} ${dayName(end, plan.now)}. A cleaner time may appear when the rest arrives.`;
  }
  return null;
}

export function facts(plan: Plan, { collectedAt }: Forecast): string {
  const { now, values } = plan;
  const end = timeOf(plan, values.length);
  return `Forecast collected at ${clock(collectedAt)} ${dayName(collectedAt, now)}. It reaches ${clock(end)} ${dayName(end, now)}.`;
}

const otherDay = (finish: number, start: number, now: number) =>
  dayName(finish, now) === dayName(start, now) ? "" : ` ${dayName(finish, now)}`;

const percentLess = (from: number, to: number) => (from === 0 ? 0 : Math.round((1 - to / from) * 100));

function change(from: number, to: number): string {
  if (from === 0 && to > 0) return "more carbon than";
  const percent = percentLess(from, to);
  if (percent === 0) return "about the same carbon as";
  return percent > 0 ? `${percent}% less carbon than` : `${-percent}% more carbon than`;
}
