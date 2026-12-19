import { z } from "zod";
import { HALF_HOUR, type Forecast } from "../shared/forecast.ts";
import { REGIONS } from "../shared/regions.ts";

const TIMEOUT = 10_000;
/** Central London districts that the API only knows with a letter after them. Each has an A, such as SW1A. */
const NEEDS_LETTER = /^(SW1|W1|WC[12]|EC[1-4])$/;

const time = z.string().transform((text) => Date.parse(text)).pipe(z.number().multipleOf(HALF_HOUR));
const intensity = z.object({ forecast: z.number().nonnegative() });
const nationalAnswer = z.object({
  data: z.array(z.object({ from: time, intensity })).default([]),
});
const regionalAnswer = z.object({
  data: z.array(z.object({
    from: time,
    regions: z.array(z.object({ regionid: z.number(), intensity })),
  })).default([]),
});
const postcodeAnswer = z.object({
  data: z.tuple([z.object({ regionid: z.number().refine((id) => id in REGIONS) })]),
});

/** The parts of the Carbon Intensity API that Off-Peak uses. Every function throws if the answer is unusable. */
export function createSource(address: string) {
  const ask = (path: string) => fetch(`${address}${path}`, { signal: AbortSignal.timeout(TIMEOUT) });

  async function askForecast(path: string): Promise<unknown> {
    const response = await ask(path);
    if (!response.ok) throw new Error(`The source answered ${response.status}`);
    return response.json();
  }

  return {
    async national(now: number): Promise<Forecast> {
      const { data } = nationalAnswer.parse(await askForecast(`/intensity/${stamp(now)}/fw48h`));
      return assemble(now, data.map(({ from, intensity }) => ({ from, value: intensity.forecast })));
    },

    async regional(now: number): Promise<Map<number, Forecast>> {
      const { data } = regionalAnswer.parse(await askForecast(`/regional/intensity/${stamp(now)}/fw48h`));
      return new Map(Object.keys(REGIONS).map(Number).map((id) => {
        const points = data.map(({ from, regions }) => {
          const region = regions.find(({ regionid }) => regionid === id);
          if (!region) throw new Error(`The forecast leaves out region ${id}`);
          return { from, value: region.intensity.forecast };
        });
        return [id, assemble(now, points)];
      }));
    },

    /** The region a postcode is in, or null if the source does not cover it. */
    async regionOf(outward: string): Promise<number | null> {
      const response = await ask(`/regional/postcode/${outward}${NEEDS_LETTER.test(outward) ? "A" : ""}`);
      if (response.status === 400) return null;
      if (!response.ok) throw new Error(`The source answered ${response.status}`);
      return postcodeAnswer.parse(await response.json()).data[0].regionid;
    },
  };
}

export type Source = ReturnType<typeof createSource>;

/** The API wants times without seconds, such as 2026-12-19T15:00Z. */
const stamp = (now: number) => `${new Date(now).toISOString().slice(0, 16)}Z`;

function assemble(now: number, points: { from: number; value: number }[]): Forecast {
  const start = points[0]?.from;
  if (start === undefined) throw new Error("The source has no forecast");
  if (points.some(({ from }, i) => from !== start + i * HALF_HOUR)) throw new Error("The forecast has a gap");
  if (start > now || start + points.length * HALF_HOUR <= now) throw new Error("The forecast does not cover the present");
  return { collectedAt: now, start, values: points.map(({ value }) => value) };
}
