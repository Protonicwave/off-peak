import { useState } from "react";
import { duration } from "../shared/times.ts";
import { JOBS, type Job } from "../shared/wording.ts";
import type { Place } from "./place.ts";
import { PostcodeField } from "./PostcodeField.tsx";

const LONGEST = 24;

interface Props {
  /** The postcode the page is answering for, which may not be the one in the box. */
  postcode: string;
  regionName: string;
  job: Job;
  slots: number;
  daytime: boolean;
  onPlace: (place: Place) => void;
  onJob: (job: Job) => void;
  onSlots: (slots: number) => void;
  onDaytime: (daytime: boolean) => void;
}

export function Controls({ postcode, regionName, job, slots, daytime, onPlace, onJob, onSlots, onDaytime }: Props) {
  const [problem, setProblem] = useState<string | null>(null);
  const region = regionName.replace("the ", "");

  return (
    <div className="wrap question">
      <Choice label="Job" value={job} options={Object.entries(JOBS).map(([value, { name }]) => [value as Job, name])} onChange={onJob} />
      <div role="group" aria-labelledby="length">
        <span className="name" id="length">Length</span>
        <div className="box length">
          <button type="button" aria-label="30 minutes shorter" disabled={slots === 1} onClick={() => onSlots(slots - 1)}>−</button>
          <select aria-labelledby="length" value={slots} onChange={(event) => onSlots(Number(event.target.value))}>
            {Array.from({ length: LONGEST }, (_, i) => <option key={i} value={i + 1}>{duration(i + 1)}</option>)}
          </select>
          <button type="button" aria-label="30 minutes longer" disabled={slots === LONGEST} onClick={() => onSlots(slots + 1)}>+</button>
        </div>
      </div>
      <PostcodeField postcode={postcode} region={region} invalid={problem !== null} onFound={onPlace} onProblem={setProblem} />
      <Choice label="When" value={daytime} options={[[true, "Daytime only"], [false, "Day or night"]]} onChange={onDaytime} />
      <p className={problem ? "hint error" : "visually-hidden"} id="region" role="status">
        {problem ? `${problem} Still showing` : "Showing"} {postcode}: {region}
      </p>
      {JOBS[job].daytime && !daytime && (
        <p className="hint">Dorset and Wiltshire Fire and Rescue says <a href="https://www.dwfire.org.uk/safety/safety-at-home/causes-of-fires/tumble-dryers-washing-machines">never to use washing machines or tumble dryers overnight</a>.</p>
      )}
    </div>
  );
}

interface ChoiceProps<T> {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}

/** A few options, all on show. */
function Choice<T>({ label, value, options, onChange }: ChoiceProps<T>) {
  return (
    <div className="pick" role="group" aria-label={label}>
      <span className="name">{label}</span>
      <div className="choices">
        {options.map(([option, name]) => (
          <button key={name} type="button" aria-pressed={option === value} onClick={() => onChange(option)}>{name}</button>
        ))}
      </div>
    </div>
  );
}
