import { HALF_HOUR, type Forecast } from "./forecast.ts";
import { finishOf, mean, timeOf, type Plan } from "./plan.ts";
import type { Evening } from "./evening.ts";
import { clock, dayName, duration } from "./times.ts";

export const JOBS = {
  wash: { noun: "wash", daytime: true },
  dry: { noun: "drying load", daytime: true },
  car: { noun: "car charge", daytime: false },
  other: { noun: "job", daytime: false },
};
export type Job = keyof typeof JOBS;

/** A forecast normally reaches two days ahead. Below one day, people should be told. */
const SHORT = 48;
/** The collector normally succeeds every 30 minutes. */
const OLD = 4;

/** A length in front of a job: "2 hour" wash. */
export const jobLength = (slots: number) => duration(slots).replace(/s$/, "");

/** The word before that length. 8 and 11 start with a vowel sound. */
export const article = (slots: number) => (/^(8|11)/.test(jobLength(slots)) ? "an" : "a");

interface Answer {
  headline: string;
  sentence: string;
}

export function answer(plan: Plan, place: string, job: Job, daytime: boolean): Answer {
  const { best, values, flat, slots, now } = plan;
  const said = (i: number) => `${clock(timeOf(plan, i))} ${dayName(timeOf(plan, i), now)}`;

  if (values.length === 0) {
    return {
      headline: "No forecast at the moment",
      sentence: `Off-Peak has no forecast for ${place} from now on. It will keep trying, so leave this page open or come back later.`,
    };
  }
  if (best === null) {
    return {
      headline: "No slot is long enough",
      sentence: `The forecast reaches ${said(values.length)}, which leaves no ${daytime ? "daytime " : ""}room for ${article(slots)} ${jobLength(slots)} ${JOBS[job].noun}. Try a shorter one${daytime && values.length >= slots ? ", or allow the night" : ""}.`,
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
      sentence: `Done by ${clock(finish)}${otherDay(finish, now, now)}. No later ${daytime ? "daytime " : ""}start in this forecast is cleaner.`,
    };
  }
  const reason = plan.backup
    ? `. No other ${daytime ? "daytime " : ""}start in this forecast has more wind and solar power.`
    : `, with ${change(mean(plan, 0), mean(plan, best))} starting now.`;
  return {
    headline: `Start at ${said(best)}`,
    sentence: `Done by ${clock(finish)}${otherDay(finish, timeOf(plan, best), now)}${reason}`,
  };
}

/** A start time's carbon against starting now, short enough for the hill. Nothing if there is no comparison to make. */
export function saving(plan: Plan, start: number): string {
  return start === 0 || plan.flat || plan.backup ? "" : against(mean(plan, 0), mean(plan, start));
}

/** What a day's button says about the best start that day. */
export function dayNote(plan: Plan, start: number): string {
  if (plan.flat) return "Very clean";
  if (start === 0) return "No waiting";
  if (plan.backup) return start === plan.best ? "Cleanest" : "Less clean";
  return saving(plan, start);
}

/** What the page says about a start time the visitor is trying out. It is against starting now, as the answer is. */
export function comparison(plan: Plan, tried: number): { when: string; result: string } {
  const { flat, now } = plan;
  const start = timeOf(plan, tried);
  const finish = timeOf(plan, finishOf(plan, tried));
  const difference = () => {
    if (tried === 0) return "";
    if (flat) return "just as clean, ";
    if (!plan.backup) return `${change(mean(plan, 0), mean(plan, tried))} starting now, `;
    const less = percentLess(mean(plan, 0), mean(plan, tried));
    if (less === 0) return "about as much wind and solar power as starting now, ";
    return `${less > 0 ? "less" : "more"} wind and solar power than starting now, `;
  };
  return {
    when: tried === 0 ? "Starting now" : `${clock(start)} ${dayName(start, now)}`,
    result: `${difference()}done by ${clock(finish)}${otherDay(finish, start, now)}.`,
  };
}

/** Why the block cannot move when the job fits in one place only. */
export function onlyStart(plan: Plan, daytime: boolean): string {
  const end = timeOf(plan, plan.values.length);
  const advice = plan.slots > 1 ? "Try a shorter job, or check back later." : "Check back later.";
  return `This is the only ${daytime ? "daytime " : ""}start that fits before the forecast ends at ${clock(end)} ${dayName(end, plan.now)}. ${advice}`;
}

/** A warning about the forecast, or null if there is nothing wrong with it. */
export function notice(plan: Plan, { collectedAt }: Forecast): string | null {
  const age = Math.floor((plan.now - collectedAt) / HALF_HOUR);
  if (plan.values.length === 0) return null;
  if (plan.backup) {
    return "This is a rougher guide than usual. The carbon forecast has run short, so Off-Peak is going by the wind and solar forecast for the whole of Great Britain.";
  }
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

/** What the accuracy record adds up to, one sentence at a time. */
export function record(evenings: Evening[]): string[] {
  const results = evenings.flatMap(({ result }) => result ?? []);
  const unanswered = evenings.length - results.length;
  const sentences = [];
  if (results.length > 0) {
    const total = (key: "sixPm" | "suggested" | "best") => results.reduce((sum, result) => sum + result[key], 0);
    const worse = results.filter(({ sixPm, suggested }) => suggested > sixPm).length;
    sentences.push(
      `Over ${count(results.length)}, the suggested start had ${change(total("sixPm"), total("suggested"))} starting at 6pm.`,
      `The cleanest start possible had ${change(total("sixPm"), total("best"))} starting at 6pm.`,
      worse === 0 ? "The suggestion was never worse than starting at 6pm." : `The suggestion was worse than starting at 6pm on ${count(worse)}.`,
    );
  }
  if (unanswered > 0) sentences.push(`Off-Peak had no answer on ${count(unanswered)}.`);
  return sentences;
}

/** One amount of carbon against another, without saying what either is. */
export function against(from: number, to: number): string {
  return change(from, to).replace(/ carbon (than|as)$/, "");
}

const count = (evenings: number) => `${evenings} ${evenings === 1 ? "evening" : "evenings"}`;

const otherDay = (finish: number, start: number, now: number) =>
  dayName(finish, now) === dayName(start, now) ? "" : ` ${dayName(finish, now)}`;

const percentLess = (from: number, to: number) => (from === 0 ? 0 : Math.round((1 - to / from) * 100));

function change(from: number, to: number): string {
  if (from === 0 && to > 0) return "more carbon than";
  const percent = percentLess(from, to);
  if (percent === 0) return "about the same carbon as";
  return percent > 0 ? `${percent}% less carbon than` : `${-percent}% more carbon than`;
}
