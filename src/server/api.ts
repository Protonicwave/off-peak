import { Hono } from "hono";
import { outwardCode, REGIONS } from "../shared/regions.ts";
import type { Source } from "./source.ts";
import type { Store } from "./store.ts";

export function createApi(source: Source, store: Store) {
  const api = new Hono();

  api.get("/api/forecasts/:region", async (c) => {
    const region = Number(c.req.param("region"));
    if (!(region in REGIONS)) return c.json({ error: "There is no such region" }, 404);
    const forecast = await store.usableForecast(region);
    return forecast ? c.json(forecast) : c.json({ error: "No forecast has been collected yet" }, 503);
  });

  api.get("/api/evenings", async (c) => c.json(await store.evenings()));

  api.get("/api/outcomes", async (c) => c.json(await store.outcomes()));

  api.get("/api/postcodes/:postcode", async (c) => {
    const outward = outwardCode(c.req.param("postcode"));
    if (!outward) return c.json({ error: "That is not a postcode" }, 404);

    const known = await store.regionOf(outward);
    if (known !== null) return c.json({ region: known });

    const region = await source.regionOf(outward);
    if (region === null) return c.json({ error: "That postcode is not covered" }, 404);
    await store.saveRegionOf(outward, region);
    return c.json({ region });
  });

  api.onError((error, c) => {
    console.error("Request failed:", error);
    return c.json({ error: "Off-Peak cannot answer at the moment" }, 503);
  });

  return api;
}
