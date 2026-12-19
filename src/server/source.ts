import { z } from "zod";
import { FUELS, HALF_HOUR, type Forecast, type Mix, type Outcome } from "../shared/forecast.ts";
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
const grams = z.number().nonnegative().nullable();
const pastAnswer = z.object({
  data: z.array(z.object({ from: time, intensity: z.object({ forecast: grams, actual: grams }) })),
});
const windAndSolarAnswer = z.object({
  data: z.array(z.object({ startTime: time, psrType: z.enum(["Solar", "Wind Onshore", "Wind Offshore"]), quantity: z.number().nonnegative() })),
});
/** An unusable mix is dropped, because the forecast is still good without it. */
const generationmix = z.array(z.object({ fuel: z.string(), perc: z.number().nonnegative() })).catch([]);
const regionalAnswer = z.object({
  data: z.array(z.object({
    from: time,
    regions: z.array(z.object({ regionid: z.number(), intensity, generationmix })),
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

  /** What was forecast and what happened nationally in each half hour. Either is null if it is not known. */
  async function past(from: number, to: number) {
    const { data } = pastAnswer.parse(await askForecast(`/intensity/${stamp(from)}/${stamp(to)}`));
    return data.filter(({ from: time }) => time >= from && time < to).map(({ from: at, intensity }) => ({ at, ...intensity }));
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
          return { from, value: region.intensity.forecast, generationmix: region.generationmix };
        });
        const mix = mixOf(points);
        return [id, { ...assemble(now, points), ...(mix && { mix }) }];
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
      const known = (await past(from, to)).flatMap(({ actual }) => actual ?? []);
      return known.length === (to - from) / HALF_HOUR ? known : null;
    },

    /** The half hours of the last day whose result is known. */
    async outcomes(now: number): Promise<Outcome[]> {
      const start = Math.floor(now / HALF_HOUR) * HALF_HOUR;
      return (await past(start - DAY, start)).flatMap(({ at, forecast, actual }) =>
        (forecast !== null && actual !== null ? { at, forecast, actual } : []));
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

function mixOf(points: { generationmix: { fuel: string; perc: number }[] }[]): Mix | null {
  const shares = FUELS.map((fuel) => [fuel, points.flatMap(({ generationmix }) => generationmix.find((part) => part.fuel === fuel)?.perc ?? [])] as const);
  return shares.every(([, share]) => share.length === points.length) ? Object.fromEntries(shares) as Mix : null;
}

function assemble(now: number, points: { from: number; value: number }[]): Forecast {
  const start = points[0]?.from;
  if (start === undefined) throw new Error("The source has no forecast");
  if (points.some(({ from }, i) => from !== start + i * HALF_HOUR)) throw new Error("The forecast has a gap");
  if (start > now || start + points.length * HALF_HOUR <= now) throw new Error("The forecast does not cover the present");
  return { collectedAt: now, start, values: points.map(({ value }) => value) };
}
