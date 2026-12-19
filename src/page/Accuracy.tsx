import { useEffect, useState } from "react";
import type { Evening } from "../shared/evening.ts";
import { clock, dayName } from "../shared/times.ts";
import { against, record } from "../shared/wording.ts";

export function Accuracy() {
  const [evenings, setEvenings] = useState<Evening[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/evenings")
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("No record"))))
      .then(setEvenings)
      .catch(() => setFailed(true));
  }, []);

  return (
    <>
      <p>Each evening, Off-Peak keeps the start it suggested at 6pm for a 2 hour daytime wash. Once the forecast has run its course, up to two days later, it checks what happened. This is only possible for Great Britain as a whole, so your area may differ.</p>
      {failed && <p>The record cannot be loaded at the moment.</p>}
      {evenings?.length === 0 && <p>No evening has been checked yet.</p>}
      {evenings && evenings.length > 0 && (
        <>
          <p>{record(evenings).join(" ")}</p>
          <details>
            <summary>See every evening as a table</summary>
            <div className="figures" tabIndex={0} role="region" aria-label="Accuracy table">
              <table>
                <thead><tr><th scope="col">At 6pm</th><th scope="col">Suggested start</th><th scope="col">Carbon</th><th scope="col">Best possible</th></tr></thead>
                <tbody>{evenings.map((evening) => <Row key={evening.at} {...evening} />)}</tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </>
  );
}

function Row({ at, backup, result }: Evening) {
  return (
    <tr>
      <th scope="row">{day.format(at)}</th>
      {result ? (
        <>
          <td>{clock(result.start)} {dayName(result.start, at).replace("today", "that day").replace("tomorrow", "the next day")}{backup && " (backup)"}</td>
          <td>{against(result.sixPm, result.suggested)}</td>
          <td>{against(result.sixPm, result.best)}</td>
        </>
      ) : <td colSpan={3}>No answer</td>}
    </tr>
  );
}

const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric" });
