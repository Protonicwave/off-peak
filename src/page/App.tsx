import { useState } from "react";
import { makePlan, timeOf } from "../shared/plan.ts";
import { REGIONS } from "../shared/regions.ts";
import { answer, facts, JOBS, notice, type Job } from "../shared/wording.ts";
import { Controls } from "./Controls.tsx";
import { Detail } from "./Detail.tsx";
import { Horizon } from "./Horizon.tsx";
import { remember, remembered } from "./memory.ts";
import { Notes } from "./Notes.tsx";
import { rememberedPlace, rememberPlace, type Place } from "./place.ts";
import { useForecast } from "./useForecast.ts";

const DETAIL = "off-peak-detail";

export function App() {
  const [{ postcode, region }, setPlace] = useState(rememberedPlace);
  const [job, setJob] = useState<Job>("wash");
  const [slots, setSlots] = useState(4);
  const [daytime, setDaytime] = useState(true);
  /** The start time being tried instead of the best one. A time, not a position, so that it stays put as time passes. */
  const [tried, setTried] = useState<number | null>(null);
  const [detailed, setDetailed] = useState(() => remembered(DETAIL, false));

  const latest = useForecast(region);
  const forecast = latest?.forecast ?? null;
  const place = REGIONS[region]!;
  const plan = makePlan(forecast, latest?.now ?? Date.now(), slots, daytime);
  /** The same as a half hour of the plan, unless the job no longer fits there. */
  const triedSlot = plan.allowed.find((slot) => timeOf(plan, slot) === tried) ?? null;
  const warning = forecast && notice(plan, forecast);
  const { headline, sentence } = latest
    ? answer(plan, place, job, daytime)
    : { headline: "Checking the forecast", sentence: `Off-Peak is finding the cleanest time in ${place}.` };

  /** Any new question goes back to the best time. */
  const asking = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setTried(null);
  };

  return (
    <>
      <a className="skip" href="#answer">Skip to the answer</a>
      <header className="wrap top">
        <a className="mark" href="#answer">Off-Peak</a>
        <nav aria-label="Main"><a href="#accuracy">Accuracy</a><a href="#about">About</a></nav>
      </header>
      <main>
        <Controls
          postcode={postcode}
          regionName={place}
          job={job}
          slots={slots}
          daytime={daytime}
          onPlace={asking((found: Place) => {
            setPlace(found);
            rememberPlace(found);
          })}
          onJob={asking((next: Job) => {
            setJob(next);
            setDaytime(JOBS[next].daytime);
          })}
          onSlots={asking(setSlots)}
          onDaytime={asking(setDaytime)}
        />
        <section className="wrap answer" id="answer" aria-live="polite" aria-busy={!latest}>
          <h1>{headline}</h1>
          <p>{sentence.replace(/(\d½?) (hour|minute)/g, "$1\u00a0$2")}</p>
          {warning && <p className="notice">{warning}</p>}
        </section>
        <Horizon
          plan={plan}
          place={place}
          job={job}
          daytime={daytime}
          tried={triedSlot}
          onTry={setTried}
        />
        {forecast && plan.values.length > 0 && (
          <div className="wrap">
            <div className="more">
              <button
                className="key"
                type="button"
                aria-expanded={detailed}
                onClick={() => {
                  setDetailed(!detailed);
                  remember(DETAIL, !detailed);
                }}
              >
                {detailed ? "Hide the detail" : "Show the detail"}
              </button>
              <p className="facts">{facts(plan, forecast)}{daytime && " The pale hours are night, 11pm to 7am."}</p>
            </div>
            {detailed && <Detail plan={plan} forecast={forecast} place={place} job={job} tried={triedSlot} />}
          </div>
        )}
        <Notes />
      </main>
    </>
  );
}
