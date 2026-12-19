import { useRef, useState, type FormEvent } from "react";
import { outwardCode } from "../shared/regions.ts";
import type { Place } from "./place.ts";

interface Props {
  /** The postcode the page is answering for, which may not be the one in the box. */
  postcode: string;
  regionName: string;
  onFound: (place: Place) => void;
}

export function PostcodeField({ postcode, regionName, onFound }: Props) {
  const field = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const searches = useRef(0);
  const where = `${postcode}: ${regionName.replace("the ", "")}`;

  async function find(event: FormEvent) {
    event.preventDefault();
    const entry = field.current!.value.trim();
    const search = ++searches.current;
    const found = await lookUp(entry);
    if (search !== searches.current) return;
    if (typeof found === "string") {
      setProblem(found);
      field.current!.focus();
    } else {
      setProblem(null);
      onFound(found);
    }
  }

  return (
    <form onSubmit={find} noValidate>
      <label className="legend" htmlFor="postcode">First half of your postcode</label>
      <div className="row">
        <input
          ref={field}
          className="field"
          id="postcode"
          defaultValue={postcode}
          autoComplete="postal-code"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={8}
          aria-describedby="region"
          aria-invalid={problem !== null}
        />
        <button className="key" type="submit">Find region</button>
      </div>
      <p className={problem ? "hint error" : "hint"} id="region" role="status">{problem ? `${problem} Still showing` : "Showing"} {where}</p>
    </form>
  );
}

/** Where the postcode is, or what to tell the visitor instead. Only its first half leaves the browser. */
async function lookUp(entry: string): Promise<Place | string> {
  if (!entry) return "Enter the first half of your postcode, such as NG7.";
  const postcode = outwardCode(entry);
  const uncovered = `No forecast for ${postcode ?? entry.toUpperCase()}. Off-Peak covers England, Scotland and Wales. Check the postcode, or try one nearby.`;
  if (!postcode) return uncovered;
  try {
    const response = await fetch(`/api/postcodes/${postcode}`);
    if (response.ok) return { postcode, region: (await response.json()).region };
    if (response.status === 404) return uncovered;
  } catch {
    // Being offline gets the same message as a server that cannot answer.
  }
  return "Off-Peak cannot look up that postcode at the moment. Try again in a few minutes.";
}
