import { HALF_HOUR } from "./forecast.ts";

/** A calendar file holding one event, with an alert when it starts. Times are in UTC, so they suit any calendar. */
export function calendarFile(noun: string, start: number, slots: number, now: number): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Off-Peak//EN",
    "BEGIN:VEVENT",
    `UID:${start}-${slots}@off-peak`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(start + slots * HALF_HOUR)}`,
    `SUMMARY:Start the ${noun}`,
    "DESCRIPTION:Forecasts change\\, so check Off-Peak again before then.",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:Start the ${noun}`,
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

/** A time as calendars write it: 20261219T180000Z. */
const stamp = (time: number) => `${new Date(time).toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
