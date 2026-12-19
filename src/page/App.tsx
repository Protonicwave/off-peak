import { useState } from "react";
import { HALF_HOUR } from "../shared/forecast.ts";
import { makePlan } from "../shared/plan.ts";
import { REGIONS } from "../shared/regions.ts";
import { answer, facts, JOBS, notice, type Job } from "../shared/wording.ts";
import { Figures } from "./Figures.tsx";
import { Horizon } from "./Horizon.tsx";
import { Notes } from "./Notes.tsx";
import { rememberedPlace, rememberPlace, type Place } from "./place.ts";
import { Question } from "./Question.tsx";
import { useForecast } from "./useForecast.ts";

export function App() {
  const [{ postcode, region }, setPlace] = useState(rememberedPlace);
  const [job, setJob] = useState<Job>("wash");
  const [slots, setSlots] = useState(4);
  const [daytime, setDaytime] = useState(true);
  /** The start time being tried instead of the best one. A time, not a position, so that it stays put as time passes. */
  const [tried, setTried] = useState<number | null>(null);

  const latest = useForecast(region);
  const forecast = latest?.forecast ?? null;
  const place = REGIONS[region]!;
  const plan = makePlan(forecast, latest?.now ?? Date.now(), slots, daytime);
  const triedSlot = tried === null ? null : (tried - plan.start) / HALF_HOUR;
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
        <Question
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
          tried={triedSlot !== null && plan.allowed.includes(triedSlot) ? triedSlot : null}
          onTry={setTried}
        />
        {forecast && plan.values.length > 0 && (
          <div className="wrap">
            <p className="facts">{facts(plan, forecast)}{daytime && " The pale hours are night, 11pm to 7am."}</p>
            <Figures plan={plan} />
          </div>
        )}
        <Notes />
      </main>
    </>
  );
}
