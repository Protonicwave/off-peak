import { useRef, useState, type FormEvent } from "react";
import { outwardCode } from "../shared/regions.ts";

interface Props {
  place: string;
  onRegion: (region: number) => void;
}

export function PostcodeField({ place, onRegion }: Props) {
  const field = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const searches = useRef(0);

  async function find(event: FormEvent) {
    event.preventDefault();
    const entry = field.current!.value.trim();
    const search = ++searches.current;
    const found = await lookUp(entry);
    if (search !== searches.current) return;
    if (typeof found === "number") {
      setProblem(null);
      onRegion(found);
    } else {
      setProblem(found);
      field.current!.focus();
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
          defaultValue="NG7"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={8}
          aria-describedby="region"
          aria-invalid={problem !== null}
        />
        <button className="key" type="submit">Find region</button>
      </div>
      <p className={problem ? "hint error" : "hint"} id="region" role="status">{problem ?? place.replace("the ", "")}</p>
    </form>
  );
}

/** The number of the region, or what to tell the visitor instead. */
async function lookUp(entry: string): Promise<number | string> {
  if (!entry) return "Enter the first half of your postcode, such as NG7.";
  try {
    const response = await fetch(`/api/postcodes/${encodeURIComponent(entry)}`);
    if (response.ok) return (await response.json()).region;
    if (response.status === 404) {
      return `No forecast for ${outwardCode(entry) ?? entry.toUpperCase()}. Off-Peak covers England, Scotland and Wales. Check the postcode, or try one nearby.`;
    }
  } catch {
    // Being offline gets the same message as a server that cannot answer.
  }
  return "Off-Peak cannot look up that postcode at the moment. Try again in a few minutes.";
}
