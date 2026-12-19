import { useState, type ReactNode } from "react";
import { article, JOBS, jobLength, type Job } from "../shared/wording.ts";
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

/** The question as a sentence, with the parts people can change inside it. */
export function Question({ postcode, regionName, job, slots, daytime, onPlace, onJob, onSlots, onDaytime }: Props) {
  const [problem, setProblem] = useState<string | null>(null);
  const where = `${postcode}: ${regionName.replace("the ", "")}`;

  return (
    <div className="wrap question">
      <div className="ask">
        When should I run {article(slots)}{" "}
        <Choice label="How long it takes" value={String(slots)} onChange={(value) => onSlots(Number(value))}>
          {Array.from({ length: LONGEST }, (_, i) => <option key={i} value={i + 1}>{jobLength(i + 1)}</option>)}
        </Choice>{" "}
        <Choice label="What you are running" value={job} onChange={(value) => onJob(value as Job)}>
          {Object.entries(JOBS).map(([name, { noun }]) => <option key={name} value={name}>{noun}</option>)}
        </Choice>{" "}
        in{" "}
        <span className="nowrap">
          <PostcodeField postcode={postcode} invalid={problem !== null} onFound={onPlace} onProblem={setProblem} />,
        </span>{" "}
        <span className="nowrap">
          <Choice label="When it could run" value={daytime ? "day" : "any"} onChange={(value) => onDaytime(value === "day")}>
            <option value="day">in the daytime</option>
            <option value="any">day or night</option>
          </Choice>?
        </span>
      </div>
      <p className={problem ? "hint error" : "hint"} id="region" role="status">{problem ? `${problem} Still showing` : "Showing"} {where}</p>
      {JOBS[job].daytime && !daytime && (
        <p className="hint">Dorset and Wiltshire Fire and Rescue says <a href="https://www.dwfire.org.uk/safety/safety-at-home/causes-of-fires/tumble-dryers-washing-machines">never to use washing machines or tumble dryers overnight</a>.</p>
      )}
    </div>
  );
}

interface ChoiceProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}

function Choice({ label, value, onChange, children }: ChoiceProps) {
  return <select className="blank" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>{children}</select>;
}
