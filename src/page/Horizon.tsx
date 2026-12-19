import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { calendarFile } from "../shared/calendar.ts";
import { heights, LABEL_WIDTH, labels, nights, outline, topBehind, topOver, WINDOW, windowStart } from "../shared/hill.ts";
import { bestByDay, timeOf, type Plan } from "../shared/plan.ts";
import { capital, clock, dayLabel, dayName } from "../shared/times.ts";
import { comparison, dayNote, gain, JOBS, onlyStart, type Job } from "../shared/wording.ts";

/** How many half hours the marker's words reach each way on a phone, when they are about wind and solar. */
const BACKUP_LABEL = 16;

interface Props {
  plan: Plan;
  place: string;
  job: Job;
  daytime: boolean;
  /** The half hour being tried, or null for the best one. */
  tried: number | null;
  onTry: (time: number | null) => void;
}

export function Horizon({ plan, place, job, daytime, tried, onTry }: Props) {
  const { values, slots, allowed, best, flat } = plan;
  const hill = useRef<HTMLDivElement>(null);
  /** Which half hour of the block is being dragged, counted from its first. */
  const grip = useRef<number | null>(null);
  /** Where a phone's view stays during a drag, so that the hill keeps still under the finger. */
  const [held, setHeld] = useState<number | null>(null);
  /** Whether the next move is shown as a slide. A drag or a key press moves the block at once. */
  const [sliding, setSliding] = useState(false);
  const chosen = tried ?? (flat ? null : best);
  const none = best === null;
  const current = tried ?? best;
  const position = allowed.indexOf(current ?? -1);
  const from = held ?? windowStart(plan, chosen ?? 0);
  const days = bestByDay(plan);

  const moveTo = (slot: number, slide = false) => {
    setSliding(slide);
    onTry(slot === best && !flat ? null : timeOf(plan, slot));
  };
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

  function slotAt({ clientX }: PointerEvent): number {
    const box = hill.current!.getBoundingClientRect();
    return Math.floor(((clientX - box.left) / box.width) * values.length);
  }

  function dragTo(event: PointerEvent) {
    if (grip.current === null) return;
    const want = slotAt(event) - grip.current;
    const nearest = allowed.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
    if (nearest !== chosen) moveTo(nearest);
  }

  /** Picking up the block keeps hold of it. Pressing anywhere else starts the job there. */
  function onPointerDown(event: PointerEvent) {
    if (none || event.button) return;
    const slot = slotAt(event);
    grip.current = chosen !== null && slot >= chosen && slot < chosen + slots ? slot - chosen : 0;
    setHeld(from);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function letGo() {
    grip.current = null;
    setHeld(null);
    setSliding(true);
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
    if (flat) return "Drag along the hill to plan a time anyway.";
    return days.length > 1 ? "Higher is cleaner. Pick a day, or drag the block." : "Higher is cleaner. Drag the block to try another time.";
  };

  return (
    <section aria-labelledby="forecast">
      <h2 className="visually-hidden" id="forecast">
        {plan.backup ? "Wind and solar power across Great Britain" : `How clean electricity will be in ${place}`}
      </h2>
      <div className="wrap controls">
        <div>
          <div className="row">
            {chosen !== null && chosen > 0 && (
              <a
                className="key main"
                download="off-peak.ics"
                href={`data:text/calendar;charset=utf-8,${encodeURIComponent(calendarFile(JOBS[job].noun, timeOf(plan, chosen), slots, plan.now))}`}
              >
                Add to calendar
              </a>
            )}
            <button className="key" type="button" disabled={none || position === 0} onClick={() => moveToPosition(position - 1)}>Earlier</button>
            <button className="key" type="button" disabled={none || position === allowed.length - 1} onClick={() => moveToPosition(position + 1)}>Later</button>
          </div>
          <p className="try">
            {compared && <><strong>{capital(compared.when)}: </strong>{compared.result}</>}
            {!compared && !none && help()}
          </p>
        </div>
        <div className="days" role="group" aria-label="Best start each day">
          {days.map((slot) => (
            <button
              key={slot}
              className={slot === best && !flat ? "day best" : "day"}
              type="button"
              aria-pressed={slot === chosen}
              onClick={() => moveTo(slot, true)}
            >
              <span>{dayLabel(timeOf(plan, slot), plan.now)}</span>
              <strong>{flat ? "Any time" : startName(plan, slot)}</strong>
              <span>{dayNote(plan, slot)}</span>
            </button>
          ))}
        </div>
      </div>
      <div
        className={`view${sliding ? " sliding" : ""}${allowed.length < 2 ? " fixed" : ""}`}
        role="slider"
        tabIndex={0}
        aria-label="Start time"
        aria-describedby="start-help"
        aria-disabled={none}
        {...slider}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={dragTo}
        onPointerUp={(event) => {
          dragTo(event);
          letGo();
        }}
        onPointerCancel={letGo}
      >
        {values.length > 0 && (
          <div
            ref={hill}
            className="hill"
            style={{
              "--wide": Math.max(1, values.length / WINDOW),
              "--from": percent(from, values),
              "--to": percent(Math.min(from + WINDOW, values.length), values),
            } as CSSProperties}
          >
            <Hill plan={plan} daytime={daytime} chosen={chosen} />
            {labels(plan).map(({ i, text }) => (
              <span
                key={i}
                className={i < from || i + LABEL_WIDTH > from + WINDOW ? "label beyond" : "label"}
                style={{ left: percent(i, values) }}
              >
                {text}
              </span>
            ))}
          </div>
        )}
      </div>
      <p className="visually-hidden" id="start-help">Use the arrow keys to try another start time.</p>
    </section>
  );
}

/** The hill itself, its nights faded back, and the block standing on it. */
function Hill({ plan, daytime, chosen }: { plan: Plan; daytime: boolean; chosen: number | null }) {
  const { values, slots, best, flat } = plan;
  const tops = heights(plan);
  const path = outline(tops);
  const layer = { path, values };
  const trying = chosen !== best;
  const note = chosen === null ? "" : gain(plan, chosen);

  return (
    <>
      <Layer {...layer} name="whole" start={0} end={values.length} />
      {daytime && nights(plan).map(([start, end]) => <Layer key={start} {...layer} name="night" start={start} end={end} />)}
      {!flat && best !== null && trying && <Layer {...layer} name="was-best" start={best} end={best + slots} />}
      {chosen !== null && (
        <>
          <Layer {...layer} name={trying ? "block tried" : "block"} start={chosen} end={chosen + slots} />
          <div
            className={trying ? "marker tried" : "marker"}
            style={{
              "--x": percent(chosen + slots / 2, values),
              "--top": topOver(tops, chosen, slots) / 100,
              "--behind": topBehind(tops, chosen, slots, plan.backup ? BACKUP_LABEL : undefined) / 100,
              "--job": percent(slots, values),
              "--half": plan.backup ? "124px" : "72px",
            } as CSSProperties}
          >
            <div className="carry high">
              <div className="flag">
                <strong>{startName(plan, chosen)}</strong>
                {note && <span>{note}</span>}
              </div>
            </div>
            <div className="carry"><div className="grip" /></div>
          </div>
        </>
      )}
    </>
  );
}

interface LayerProps {
  name: string;
  path: string;
  values: number[];
  start: number;
  end: number;
}

/** The part of the hill between two half hours, in a colour of its own. */
function Layer({ name, path, values, start, end }: LayerProps) {
  return (
    <svg
      className={name}
      viewBox={`0 0 ${values.length} 100`}
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{ clipPath: `inset(0 ${percent(values.length - end, values)} 0 ${percent(start, values)})` }}
    >
      <path d={path} />
    </svg>
  );
}

const percent = (i: number, values: number[]) => `${(i / values.length) * 100}%`;

const startName = (plan: Plan, slot: number) => (slot === 0 ? "Now" : clock(timeOf(plan, slot)));

const bestText = (plan: Plan, best: number) =>
  plan.flat ? "Any time" : `${clock(timeOf(plan, best))} ${dayName(timeOf(plan, best), plan.now)}, the best time`;
