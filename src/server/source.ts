import { z } from "zod";
import { HALF_HOUR, type Forecast } from "../shared/forecast.ts";
import { REGIONS } from "../shared/regions.ts";

const TIMEOUT = 10_000;
const DAY = 48 * HALF_HOUR;
/** Central London districts that the API only knows with a letter after them. Each has an A, such as SW1A. */
const NEEDS_LETTER = /^(SW1|W1|WC[12]|EC[1-4])$/;

const time = z.string().transform((text) => Date.parse(text)).pipe(z.number().multipleOf(HALF_HOUR));
const intensity = z.object({ forecast: z.number().nonnegative() });
const nationalAnswer = z.object({
  data: z.array(z.object({ from: time, intensity })).default([]),
});
const actualAnswer = z.object({
  data: z.array(z.object({ from: time, intensity: z.object({ actual: z.number().nonnegative().nullable() }) })),
});
const windAndSolarAnswer = z.object({
  data: z.array(z.object({ startTime: time, psrType: z.enum(["Solar", "Wind Onshore", "Wind Offshore"]), quantity: z.number().nonnegative() })),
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

/** The parts of the Carbon Intensity API and of Elexon's that Off-Peak uses. Every function throws if the answer is unusable. */
export function createSource(carbonAddress: string, elexonAddress: string) {
  const ask = (path: string, address = carbonAddress) => fetch(`${address}${path}`, { signal: AbortSignal.timeout(TIMEOUT) });

  async function askForecast(path: string, address?: string): Promise<unknown> {
    const response = await ask(path, address);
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

    /** Megawatts of wind and solar power across Great Britain, up to the end of today or, from about 5pm, of tomorrow. */
    async windAndSolar(now: number): Promise<Forecast> {
      const path = `/forecast/generation/wind-and-solar/day-ahead?from=${day(now)}&to=${day(now + 2 * DAY)}&processType=day%20ahead&format=json`;
      const { data } = windAndSolarAnswer.parse(await askForecast(path, elexonAddress));
      const kinds = new Map<number, Map<string, number>>();
      for (const { startTime, psrType, quantity } of data) {
        if (startTime + HALF_HOUR > now) kinds.set(startTime, (kinds.get(startTime) ?? new Map()).set(psrType, quantity));
      }
      const points = [...kinds].filter(([, kind]) => kind.size === 3).sort(([a], [b]) => a - b)
        .map(([from, kind]) => ({ from, value: [...kind.values()].reduce((a, b) => a + b) }));
      return assemble(now, points);
    },

    /** What carbon intensity turned out to be nationally in each half hour, or null if it is not all known yet. */
    async actual(from: number, to: number): Promise<number[] | null> {
      const { data } = actualAnswer.parse(await askForecast(`/intensity/${stamp(from)}/${stamp(to)}`));
      const known = data.flatMap(({ from: time, intensity: { actual } }) => (time >= from && time < to && actual !== null ? actual : []));
      return known.length === (to - from) / HALF_HOUR ? known : null;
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

/** Elexon wants dates, such as 2026-12-19. */
const day = (now: number) => new Date(now).toISOString().slice(0, 10);

/** The API wants times without seconds, such as 2026-12-19T15:00Z. */
const stamp = (now: number) => `${new Date(now).toISOString().slice(0, 16)}Z`;

function assemble(now: number, points: { from: number; value: number }[]): Forecast {
  const start = points[0]?.from;
  if (start === undefined) throw new Error("The source has no forecast");
  if (points.some(({ from }, i) => from !== start + i * HALF_HOUR)) throw new Error("The forecast has a gap");
  if (start > now || start + points.length * HALF_HOUR <= now) throw new Error("The forecast does not cover the present");
  return { collectedAt: now, start, values: points.map(({ value }) => value) };
}
