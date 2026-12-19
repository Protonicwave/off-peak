import { duration } from "../shared/times.ts";
import { JOBS, type Job } from "../shared/wording.ts";

const SHORTEST = 1;
const LONGEST = 24;

interface Props {
  job: Job;
  slots: number;
  daytime: boolean;
  onJob: (job: Job) => void;
  onSlots: (slots: number) => void;
  onDaytime: (daytime: boolean) => void;
}

export function Question({ job, slots, daytime, onJob, onSlots, onDaytime }: Props) {
  return (
    <>
      <fieldset>
        <legend className="legend">What are you running?</legend>
        <div className="jobs">
          {(Object.keys(JOBS) as Job[]).map((name) => (
            <label key={name}>
              <input type="radio" name="job" checked={name === job} onChange={() => onJob(name)} />
              <span>{JOBS[name].button}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="length" role="group" aria-labelledby="length-label">
        <span className="legend" id="length-label">For how long?</span>
        <div className="row">
          <button className="key step" type="button" aria-label="30 minutes shorter" disabled={slots === SHORTEST} onClick={() => onSlots(slots - 1)}>−</button>
          <output aria-live="polite">{duration(slots)}</output>
          <button className="key step" type="button" aria-label="30 minutes longer" disabled={slots === LONGEST} onClick={() => onSlots(slots + 1)}>+</button>
        </div>
      </div>
      <div role="group" aria-labelledby="when-label">
        <span className="legend" id="when-label">When could it run?</span>
        <label className="check">
          <input type="checkbox" checked={daytime} onChange={(event) => onDaytime(event.target.checked)} />
          <span>Daytime only, <span className="nowrap">7am to 11pm</span></span>
        </label>
        {JOBS[job].daytime && !daytime && (
          <p className="hint">Dorset and Wiltshire Fire and Rescue says <a href="https://www.dwfire.org.uk/safety/safety-at-home/causes-of-fires/tumble-dryers-washing-machines">never to use washing machines or tumble dryers overnight</a>.</p>
        )}
      </div>
    </>
  );
}
