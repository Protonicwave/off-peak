import { useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { band, dayMarks, steps, trace } from "../shared/chart.ts";
import { averages, csv, extremes, figure, layersOf, mixFor, typicalMiss } from "../shared/detail.ts";
import { HALF_HOUR, type Forecast, type Mix, type Outcome } from "../shared/forecast.ts";
import { mean, timeOf, type Plan } from "../shared/plan.ts";
import { capital, clock, dayName } from "../shared/times.ts";
import { article, jobLength, JOBS, type Job } from "../shared/wording.ts";
import { Figures } from "./Figures.tsx";
import { useRecord } from "./useRecord.ts";

interface Props {
  plan: Plan;
  forecast: Forecast;
  place: string;
  job: Job;
  /** The half hour being tried, or null for the best one. */
  tried: number | null;
}

/** The figures behind the answer, for people who want them. */
export function Detail({ plan, forecast, place, job, tried }: Props) {
  const { values, slots, backup } = plan;
  const chosen = tried ?? (plan.flat ? null : plan.best);
  const [pointed, setPointed] = useState<number | null>(null);
  const region = place.replace("the ", "");
  const mix = mixFor(plan, forecast);
  const unit = backup ? "GW" : "g per kWh";
  /** Megawatts or grams in one step of the scale's unit. */
  const size = backup ? 1000 : 1;
  const scale = steps(Math.max(backup ? 1 : 100, ...values.map((value) => value / size)));

  /** The half hour being pointed at, or else the average over the chosen job. */
  const averaged = pointed === null && chosen !== null;
  const start = pointed ?? chosen ?? 0;
  const read = (series: number[]) => (averaged ? mean({ ...plan, values: series }, start) : series[start]!);
  const from = clock(timeOf(plan, start));
  const day = dayName(timeOf(plan, start), plan.now);

  const shared = {
    count: values.length,
    pointed,
    onPoint: setPointed,
    marks: dayMarks(plan).map(({ i, text }) => <span key={i} className="day-mark" style={{ left: percent(i, values.length) }}>{text}</span>),
  };
  const slot = (look: string) => chosen !== null && (
    <div
      className={`slot ${look}${tried === null ? "" : " tried"}`}
      style={{ left: percent(chosen, values.length), width: percent(slots, values.length) }}
    />
  );

  return (
    <div className="detail">
      <div>
        <section>
          <h3>{backup ? "Wind and solar power, Great Britain" : `Carbon intensity, ${region}`}</h3>
          <p>{backup ? "GW. Higher is cleaner." : <>g of CO<sub>2</sub> per kWh. Lower is cleaner here, the opposite of the hill.</>} Move across the chart for exact figures.</p>
          <p className="reading">
            {capital(averaged ? `${from} to ${clock(timeOf(plan, start + slots))} ${day}, average` : `${from} ${day}`)}: <strong>{figure(plan, read(values))} {unit}</strong>
          </p>
          <Chart {...shared} tall={210} scale={scale} over={slot("shaded")}>
            <path d={trace(values.map((value, i) => [i + 0.5, value / size]), scale.at(-1)!)} />
          </Chart>
        </section>
        <section>
          <h3>Where the electricity comes from{mix && `, ${region}`}</h3>
          {mix ? (
            <>
              <p>Share of supply, %.</p>
              <ul className="keys">
                {layersOf(mix).map(({ name, share }) => <li key={name} className={classOf(name)}>{name} <strong>{Math.round(read(share))}%</strong></li>)}
              </ul>
              <Chart {...shared} tall={190} scale={[0, 50, 100]} over={slot("outlined")}><Layers mix={mix} /></Chart>
            </>
          ) : <p>Not available. The fuel mix comes with the carbon forecast, and the source has not sent one that can be used. It will return by itself when the source does.</p>}
        </section>
      </div>
      <div>
        <section>
          <h3>Average over {article(slots)} {jobLength(slots)} {JOBS[job].noun}</h3>
          {plan.best !== null && (
            <table className="sums">
              <thead><tr><th scope="col">Start</th><th scope="col">{unit}</th><th scope="col">Against now</th></tr></thead>
              <tbody>{averages(plan, tried).map(({ name, value, againstNow }) => <tr key={name}><th scope="row">{name}</th><td>{value}</td><td>{againstNow}</td></tr>)}</tbody>
            </table>
          )}
          <table className="sums">
            <thead><tr><th scope="col">All {values.length / 2} hours</th><th scope="col">{unit}</th></tr></thead>
            <tbody>{extremes(plan).map(({ name, value }) => <tr key={name}><th scope="row">{name}</th><td>{value}</td></tr>)}</tbody>
          </table>
        </section>
        <Outcomes now={plan.now} />
        <section>
          <h3>Take the figures</h3>
          <a className="key" download="off-peak.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv(plan, mix))}`}>Download as CSV</a>
          <p>One row for each half hour, in UTC{mix && ", with the fuel mix"}.</p>
          <Figures plan={plan} />
        </section>
      </div>
    </div>
  );
}

/** The last day's forecast beside what happened. */
function Outcomes({ now }: { now: number }) {
  const { items, failed } = useRecord<Outcome>("/api/outcomes");
  return (
    <section>
      <h3>Forecast against what happened</h3>
      {failed && <p>The results cannot be loaded at the moment.</p>}
      {items?.length === 0 && <p>The source has no results for the last day.</p>}
      {items && items.length > 0 && <OutcomeChart outcomes={items} now={now} />}
    </section>
  );
}

function OutcomeChart({ outcomes, now }: { outcomes: Outcome[]; now: number }) {
  const [first, last] = [outcomes[0]!, outcomes.at(-1)!];
  const scale = steps(Math.max(100, ...outcomes.flatMap(({ forecast, actual }) => [forecast, actual])));
  const line = (key: "forecast" | "actual") =>
    trace(outcomes.map((outcome) => [(outcome.at - first.at) / HALF_HOUR + 0.5, outcome[key]]), scale.at(-1)!);
  const said = (time: number) => `${clock(time)} ${dayName(time, now)}`;
  return (
    <>
      <p>The last {outcomes.length / 2} hours with a result, in g per kWh. Great Britain only, because the source has no results for regions. Its latest forecast for each half hour was off by {typicalMiss(outcomes)}&nbsp;g on average.</p>
      <ul className="keys"><li className="line">What happened</li><li className="line forecast">Forecast</li></ul>
      <Chart
        tall={140}
        scale={scale}
        count={(last.at - first.at) / HALF_HOUR + 1}
        marks={<><span className="day-mark">{said(first.at)}</span><span className="day-mark last">{said(last.at)}</span></>}
      >
        <path className="forecast" d={line("forecast")} />
        <path d={line("actual")} />
      </Chart>
    </>
  );
}

/** The fuels, each standing on the ones before it. */
function Layers({ mix }: { mix: Mix }) {
  let floor = mix.gas.map(() => 0);
  return layersOf(mix).map(({ name, share }) => {
    const low = floor;
    floor = low.map((value, i) => value + share[i]!);
    return <path key={name} className={`fuel ${classOf(name)}`} d={band(low, floor)} />;
  });
}

const classOf = (fuel: string) => fuel.split(" ")[0]!.toLowerCase();

interface ChartProps {
  /** In pixels. */
  tall: number;
  /** The values written up the side, from 0 to the top. */
  scale: number[];
  /** How many half hours it covers. */
  count: number;
  /** What is written along the foot. */
  marks: ReactNode;
  over?: ReactNode;
  pointed?: number | null;
  onPoint?: (i: number | null) => void;
  /** Paths in a box one unit wide for each half hour and 100 units tall. */
  children: ReactNode;
}

function Chart({ tall, scale, count, marks, over, pointed = null, onPoint, children }: ChartProps) {
  const point = ({ clientX, currentTarget }: PointerEvent) => {
    const { left, width } = currentTarget.getBoundingClientRect();
    onPoint?.(Math.max(0, Math.min(count - 1, Math.floor(((clientX - left) / width) * count))));
  };
  return (
    <div
      className="chart"
      aria-hidden="true"
      style={{ "--tall": `${tall}px` } as CSSProperties}
      onPointerDown={point}
      onPointerMove={point}
      onPointerLeave={() => onPoint?.(null)}
    >
      {scale.map((value) => <div key={value} className="step" style={{ bottom: percent(value, scale.at(-1)!) }}><span>{value}</span></div>)}
      <svg viewBox={`0 0 ${count} 100`} preserveAspectRatio="none">{children}</svg>
      {over}
      {pointed !== null && <div className="cross" style={{ left: percent(pointed + 0.5, count) }} />}
      {marks}
    </div>
  );
}

const percent = (part: number, whole: number) => `${(part / whole) * 100}%`;
