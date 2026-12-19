import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { calendarFile } from "../shared/calendar.ts";
import { isNight, timeOf, type Plan } from "../shared/plan.ts";
import { clock, dayLabel, dayName, ukHour } from "../shared/times.ts";
import { comparison, JOBS, onlyStart, saving, type Job } from "../shared/wording.ts";

const CELLS = 24;
const HALVES = [0, 1, 2, 3];
/** The tallest bar fills this much of the plot, which leaves room for a reading above it. */
const FULL_HEIGHT = 64;
/** On a phone, a reading or the name of a day takes up to this many half hours. */
const LABEL_WIDTH = 7;

interface Props {
  plan: Plan;
  place: string;
  job: Job;
  daytime: boolean;
  loading: boolean;
  /** The half hour being tried, or null for the best one. */
  tried: number | null;
  onTry: (time: number | null) => void;
}

interface Reading {
  slot: number;
  best: boolean;
}

export function Strip({ plan, place, job, daytime, loading, tried, onTry }: Props) {
  const { values, slots, allowed, best, flat } = plan;
  const turns = useRef<HTMLDivElement>(null);
  /** Which of the chosen tabs is being dragged, counted from the first. */
  const grip = useRef<number | null>(null);
  const chosen = tried ?? (flat ? null : best);
  const none = best === null;
  const current = tried ?? best;
  const position = allowed.indexOf(current ?? -1);

  const moveTo = (slot: number) => onTry(slot === best && !flat ? null : timeOf(plan, slot));
  const moveToPosition = (next: number) => {
    const slot = allowed[Math.min(allowed.length - 1, Math.max(0, next))];
    if (slot !== undefined) moveTo(slot);
  };

  function onKeyDown(event: KeyboardEvent) {
    const positions: Record<string, number> = {
      ArrowLeft: position - 1,
      ArrowDown: position - 1,
      ArrowRight: position + 1,
      ArrowUp: position + 1,
      Home: 0,
      End: allowed.length - 1,
    };
    const next = positions[event.key];
    if (next === undefined) return;
    event.preventDefault();
    moveToPosition(next);
  }

  function cellAt({ clientX, clientY }: PointerEvent): number | null {
    for (const [n, half] of [...turns.current!.children].entries()) {
      const box = half.getBoundingClientRect();
      if (clientX >= box.left && clientX < box.right && clientY >= box.top && clientY < box.bottom) {
        return n * CELLS + Math.floor(((clientX - box.left) / box.width) * CELLS);
      }
    }
    return null;
  }

  function dragTo(event: PointerEvent) {
    const cell = cellAt(event);
    if (grip.current === null || cell === null || none) return;
    const want = cell - grip.current;
    const nearest = allowed.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
    if (nearest !== chosen) moveTo(nearest);
  }

  /** Picking up a chosen tab keeps hold of it. Pressing anywhere else starts the job there. */
  function onPointerDown(event: PointerEvent) {
    const cell = cellAt(event);
    if (cell === null || none || event.button) return;
    grip.current = within(cell, chosen, slots) ? cell - chosen! : 0;
    turns.current!.setPointerCapture(event.pointerId);
  }

  const compared = tried === null ? null : comparison(plan, tried);
  const slider = current === null
    ? { "aria-valuenow": 0, "aria-valuetext": "No time to choose" }
    : {
      "aria-valuemin": allowed[0],
      "aria-valuemax": allowed.at(-1),
      "aria-valuenow": current,
      "aria-valuetext": compared ? `${compared.when}: ${compared.result}` : bestText(plan, current),
    };

  const help = () => {
    if (allowed.length === 1) return onlyStart(plan, daytime);
    return flat ? "Slide the tabs to plan a time anyway." : "Can’t do that? Slide the blue tabs to a time that suits you.";
  };
  const visible = HALVES.filter((n) => n < 2 || loading || values.length > 2 * CELLS);

  return (
    <div className="casing">
      <h2 className="measure">
        {plan.backup ? "Wind and solar power across Great Britain: taller bars are cleaner" : `Carbon from electricity in ${place}: shorter bars are cleaner`}
      </h2>
      <div
        ref={turns}
        className={`turns${flat ? " flat" : ""}${allowed.length < 2 ? " fixed" : ""}`}
        role="slider"
        tabIndex={0}
        aria-label="Start time"
        aria-describedby="strip-help"
        aria-disabled={none}
        {...slider}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={dragTo}
        onPointerUp={(event) => {
          dragTo(event);
          grip.current = null;
        }}
        onPointerCancel={() => { grip.current = null; }}
      >
        {visible.map((n) => (
          <Half key={n} n={n} plan={plan} daytime={daytime} loading={loading} chosen={chosen} tried={tried} />
        ))}
      </div>
      <div className="under">
        <p className="try">
          {compared && <><strong>{compared.when}: </strong>{compared.result}</>}
          {!compared && !none && help()}
        </p>
        <div className="row">
          <button className="key" type="button" disabled={none || position === 0} onClick={() => moveToPosition(position - 1)}>Earlier</button>
          <button className="key" type="button" disabled={none || position === allowed.length - 1} onClick={() => moveToPosition(position + 1)}>Later</button>
          {!flat && (
            <button
              className="key"
              type="button"
              disabled={tried === null}
              onClick={() => {
                onTry(null);
                turns.current!.focus({ preventScroll: true });
              }}
            >
              Back to best time
            </button>
          )}
          {chosen !== null && chosen > 0 && (
            <a
              className="key"
              download="off-peak.ics"
              href={`data:text/calendar;charset=utf-8,${encodeURIComponent(calendarFile(JOBS[job].noun, timeOf(plan, chosen), slots, plan.now))}`}
            >
              Add to calendar
            </a>
          )}
        </div>
      </div>
      <p className="visually-hidden" id="strip-help">Use the arrow keys to try another start time.</p>
    </div>
  );
}

interface HalfProps extends Omit<Props, "place" | "job" | "onTry"> {
  /** Which 12 hours this is, counted from now. */
  n: number;
  chosen: number | null;
}

/** Twelve hours of the strip. Two sit side by side on a wide screen. */
function Half({ n, plan, daytime, loading, chosen, tried }: HalfProps) {
  const { values, slots, best, flat } = plan;
  const ceiling = Math.max(200, ...values);
  const cells = Array.from({ length: CELLS }, (_, c) => n * CELLS + c);

  const barLook = (i: number) => {
    if (i >= values.length) return "none";
    if (!flat && within(i, best, slots)) return "best";
    if (within(i, tried, slots)) return "tried";
    return daytime && isNight(timeOf(plan, i)) ? "out" : "";
  };
  /** What the blanking plate over a half hour says, or nothing if it can be chosen. */
  const plateOver = (i: number) => {
    if (loading) return "";
    if (i >= values.length) return "No forecast yet";
    return daytime && isNight(timeOf(plan, i)) ? "Night" : "";
  };

  return (
    <div className="half">
      <div className="cells plot">
        {cells.map((i) => (
          <div key={i} className={`bar ${barLook(i)}`} style={{ "--v": (values[i] ?? 0) / ceiling } as CSSProperties} />
        ))}
        {readings(plan, tried).filter(({ slot }) => Math.floor(slot / CELLS) === n).map(({ slot, best }) => (
          <span key={slot} className={best ? "reading is-best" : "reading"} style={readingPlace(values, slot, ceiling)}>
            <span className="when">{slot === 0 ? "Now" : clock(timeOf(plan, slot))}</span>{best && slot > 0 && ` ${saving(plan, slot)}`}
          </span>
        ))}
      </div>
      <div className="cells slot">
        {cells.map((i, c) => {
          const set = within(i, chosen, slots);
          return (
            <div
              key={i}
              className={set ? "tab set" : "tab"}
              style={{ gridColumn: c + 1, gridRow: 1, visibility: plateOver(i) ? "hidden" : undefined, "--k": set ? i - chosen! : 0 } as CSSProperties}
            />
          );
        })}
        {runs(cells.map(plateOver)).filter(({ text }) => text).map(({ text, from, to }) => {
          const joins = n % 2 === 0 && to === CELLS && plateOver((n + 1) * CELLS) === text;
          const joined = n % 2 === 1 && from === 0 && plateOver(n * CELLS - 1) === text;
          return (
            <span key={from} className={`plate${joins ? " joins" : ""}${joined ? " joined" : ""}`} style={{ gridColumn: `${from + 1} / ${to + 1}` }}>
              {text}
            </span>
          );
        })}
      </div>
      <div className="axis">
        {n === 0 && <span className="now">Now</span>}
        {cells.map((i, c) => {
          const time = timeOf(plan, i);
          const hour = ukHour(time);
          const onTheHour = new Date(time).getUTCMinutes() === 0;
          if (!onTheHour || hour % 3 || c > 20 || i < 5) return null;
          return (
            <span key={i} style={{ left: `${(c / CELLS) * 100}%` }}>{clock(time)}</span>
          );
        })}
      </div>
      <div className="days">
        {dayStarts(plan, cells).map(({ c, midnight }) => (
          <span
            key={c}
            className={midnight ? undefined : "carried"}
            style={{ "--c": c } as CSSProperties}
          >
            {dayLabel(timeOf(plan, cells[c]!), plan.now)}
          </span>
        ))}
      </div>
    </div>
  );
}

const bestText = (plan: Plan, best: number) =>
  plan.flat ? "Any time" : `${clock(timeOf(plan, best))} ${dayName(timeOf(plan, best), plan.now)}, the best time`;

const within = (i: number, start: number | null, slots: number) => start !== null && i >= start && i < start + slots;

/** Where to name the day: at midnight, and at the start unless midnight comes too soon after it. */
function dayStarts(plan: Plan, cells: number[]): { c: number; midnight: boolean }[] {
  const midnight = cells.findIndex((i) => clock(timeOf(plan, i)) === "midnight");
  const starts = [];
  if (midnight < 0 || midnight >= LABEL_WIDTH) starts.push({ c: 0, midnight: false });
  if (midnight >= 0) starts.push({ c: midnight, midnight: true });
  return starts;
}

/** The starts named above the bars: the one being tried, then the best and now where there is room. */
function readings({ best, flat }: Plan, tried: number | null): Reading[] {
  const clear = (a: number) => tried === null || apart(a, tried);
  const shown: Reading[] = [];
  if (tried !== null) shown.push({ slot: tried, best: false });
  if (flat || best === null) return shown;
  if (clear(best)) shown.push({ slot: best, best: true });
  if (apart(best, 0) && clear(0)) shown.push({ slot: 0, best: false });
  return shown;
}

/** On a phone, a reading starts at its own half hour, or far enough back to stay inside its half. */
const readingStart = (slot: number) => Math.min(slot % CELLS, CELLS - LABEL_WIDTH);

const apart = (a: number, b: number) =>
  Math.floor(a / CELLS) !== Math.floor(b / CELLS) || Math.abs(readingStart(a) - readingStart(b)) >= LABEL_WIDTH;

/** A reading sits just above the tallest bar it could cross. */
function readingPlace(values: number[], slot: number, ceiling: number): CSSProperties {
  const c = slot % CELLS;
  const from = slot - c + readingStart(slot);
  const tallest = Math.max(...values.slice(from, from + LABEL_WIDTH));
  return { "--c": c, bottom: `${(tallest / ceiling) * FULL_HEIGHT}%` } as CSSProperties;
}

/** Groups neighbours with the same text. */
function runs(texts: string[]): { text: string; from: number; to: number }[] {
  const groups: { text: string; from: number; to: number }[] = [];
  texts.forEach((text, i) => {
    const last = groups.at(-1);
    if (last?.text === text) last.to = i + 1;
    else groups.push({ text, from: i, to: i + 1 });
  });
  return groups;
}
