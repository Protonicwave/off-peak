import { useRef, useState, type FormEvent } from "react";
import { outwardCode } from "../shared/regions.ts";
import type { Place } from "./place.ts";

interface Props {
  /** The postcode the page is answering for, which may not be the one in the box. */
  postcode: string;
  /** The region that postcode is in. */
  region: string;
  invalid: boolean;
  onFound: (place: Place) => void;
  /** What to tell the visitor about a postcode that cannot be used, or null once one can. */
  onProblem: (problem: string | null) => void;
}

export function PostcodeField({ postcode, region, invalid, onFound, onProblem }: Props) {
  const field = useRef<HTMLInputElement>(null);
  const [entry, setEntry] = useState(postcode);
  const searches = useRef(0);

  async function find(event: FormEvent) {
    event.preventDefault();
    const search = ++searches.current;
    const found = await lookUp(entry.trim());
    if (search !== searches.current) return;
    if (typeof found === "string") {
      onProblem(found);
      field.current!.focus();
    } else {
      onProblem(null);
      setEntry((typed) => (typed === entry ? found.postcode : typed));
      onFound(found);
    }
  }

  const changed = entry !== postcode;

  return (
    <form onSubmit={find} noValidate>
      <label className="name" htmlFor="postcode">Postcode, first half</label>
      <div className={changed ? "box postcode changed" : "box postcode"}>
        <input
          ref={field}
          id="postcode"
          value={entry}
          onChange={(event) => {
            setEntry(event.target.value);
            if (event.target.value === postcode) onProblem(null);
          }}
          autoComplete="postal-code"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={8}
          aria-describedby="region"
          aria-invalid={invalid}
        />
        {changed ? <button type="submit">Find</button> : <span aria-hidden="true">{region}</span>}
      </div>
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
