import { HALF_HOUR } from "./forecast.ts";

const DAY = 48 * HALF_HOUR;

const formatter = (locale: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale, { timeZone: "Europe/London", ...options });
const hour = formatter("en-GB", { hour: "2-digit", hourCycle: "h23" });
const clockName = formatter("en-GB", { hour: "2-digit", timeZoneName: "short" });
const isoDate = formatter("sv-SE", { dateStyle: "short" });
const weekday = formatter("en-GB", { weekday: "long" });
const dayAndMonth = formatter("en-GB", { day: "numeric", month: "long" });

/** The hour in the UK, from 0 to 23. */
export const ukHour = (time: number) => Number(hour.format(time));

/** A UK time in GOV.UK style: 11:30am, midday, midnight. */
export function clock(time: number): string {
  const h = ukHour(time);
  const minute = new Date(time).getUTCMinutes();
  if (minute === 0 && h === 0) return "midnight";
  if (minute === 0 && h === 12) return "midday";
  const minutes = minute ? `:${String(minute).padStart(2, "0")}` : "";
  return `${h % 12 || 12}${minutes}${h < 12 ? "am" : "pm"}${repeats(time) ? ` ${clockName.format(time).slice(-3)}` : ""}`;
}

/** Whether the clocks going back make this time of day happen twice. */
function repeats(time: number): boolean {
  return [-2 * HALF_HOUR, 2 * HALF_HOUR].some((gap) => ukHour(time + gap) === ukHour(time));
}

/** A day as it would be said at the time given by now, to follow a clock time. */
export function dayName(time: number, now: number): string {
  const days = dayNumber(time) - dayNumber(now);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return `on ${Math.abs(days) < 7 ? weekday.format(time) : dayAndMonth.format(time)}`;
}

/** The same day as a label of its own: Today, Tomorrow, Wednesday. */
export function dayLabel(time: number, now: number): string {
  return capital(dayName(time, now).replace("on ", ""));
}

/** The same words as the start of a sentence. */
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** UK calendar days are counted, because a day has 23 or 25 hours when the clocks change. */
export const dayNumber = (time: number) => Date.parse(isoDate.format(time)) / DAY;

/** A length in half hours, in words. */
export function duration(slots: number): string {
  if (slots === 1) return "30 minutes";
  return `${Math.floor(slots / 2)}${slots % 2 ? "½" : ""} ${slots === 2 ? "hour" : "hours"}`;
}
