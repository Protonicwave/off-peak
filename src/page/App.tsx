import { useState } from "react";
import { HALF_HOUR } from "../shared/forecast.ts";
import { makePlan } from "../shared/plan.ts";
import { REGIONS } from "../shared/regions.ts";
import { answer, facts, JOBS, notice, type Job } from "../shared/wording.ts";
import { Figures } from "./Figures.tsx";
import { Notes } from "./Notes.tsx";
import { rememberedPlace, rememberPlace, type Place } from "./place.ts";
import { PostcodeField } from "./PostcodeField.tsx";
import { Question } from "./Question.tsx";
import { Strip } from "./Strip.tsx";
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
        <section className="wrap answer" id="answer" aria-live="polite" aria-busy={!latest}>
          <h1>{headline}</h1>
          <p>{sentence.replace(/(\d½?) (hour|minute)/g, "$1\u00a0$2")}</p>
          {warning && <p className="notice">{warning}</p>}
        </section>
        <div className="wrap question">
          <PostcodeField
            postcode={postcode}
            regionName={place}
            onFound={asking((found: Place) => {
              setPlace(found);
              rememberPlace(found);
            })}
          />
          <Question
            job={job}
            slots={slots}
            daytime={daytime}
            onJob={asking((next: Job) => {
              setJob(next);
              setDaytime(JOBS[next].daytime);
            })}
            onSlots={asking(setSlots)}
            onDaytime={asking(setDaytime)}
          />
        </div>
        <section className="wrap" aria-label="Carbon forecast">
          <Strip
            plan={plan}
            place={place}
            job={job}
            daytime={daytime}
            loading={!latest}
            tried={triedSlot !== null && plan.allowed.includes(triedSlot) ? triedSlot : null}
            onTry={setTried}
          />
          {forecast && plan.values.length > 0 && (
            <>
              <p className="facts">{facts(plan, forecast)}</p>
              <Figures plan={plan} />
            </>
          )}
        </section>
        <Notes />
      </main>
    </>
  );
}
