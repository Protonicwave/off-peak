import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import type { TestContext } from "node:test";
import { HALF_HOUR } from "../src/shared/forecast.ts";
import { createSource } from "../src/server/source.ts";

export const NOW = Date.parse("2026-12-19T15:10Z");

/** Half hours in the source's own shape, from the one that contains NOW. */
export const periods = (count: number, fields: object) => Array.from({ length: count }, (_, i) => ({
  from: `${new Date(Date.parse("2026-12-19T15:00Z") + i * HALF_HOUR).toISOString().slice(0, 16)}Z`,
  ...fields,
}));
export const national = (count: number) => ({ data: periods(count, { intensity: { forecast: 130, actual: null } }) });
export const regional = (count: number) => ({
  data: periods(count, { regions: Array.from({ length: 18 }, (_, i) => ({ regionid: i + 1, intensity: { forecast: 100 + i } })) }),
});

/** Wind and solar in Elexon's own shape, newest first as it sends them. Each half hour has 100 MW more than the one before. */
export const windAndSolar = (count: number) => ({
  data: periods(count, {}).flatMap(({ from }, i) => [["Solar", 0], ["Wind Offshore", 8000], ["Wind Onshore", 4000 + 100 * i]]
    .map(([psrType, quantity]) => ({ startTime: from, psrType, quantity }))).reverse(),
});

/** A stand-in for the Carbon Intensity API and Elexon on a real socket. Change `handle` to change how it behaves. */
export async function fakeSource(t: TestContext) {
  const fake = {
    requests: [] as string[],
    handle: (() => {}) as RequestListener,
    answer(status: number, body: (path: string) => unknown) {
      fake.handle = (request, response) => response.writeHead(status).end(JSON.stringify(body(request.url!)));
    },
    /** Answers every forecast route with this many half hours. */
    healthy: (count: number) => fake.answer(200, (path) => {
      if (path.startsWith("/forecast")) return windAndSolar(count);
      return path.startsWith("/regional") ? regional(count) : national(count);
    }),
  };
  const server = createServer((request, response) => {
    fake.requests.push(request.url!);
    fake.handle(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { fake, address, source: createSource(address, address) };
}
