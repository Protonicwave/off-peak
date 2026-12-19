/* node:coverage disable */ // Only wires together parts that have their own tests.
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createApi } from "./api.ts";
import { collect, collectOnSchedule } from "./collector.ts";
import { createSource } from "./source.ts";
import { createStore } from "./store.ts";

const port = Number(process.env.PORT ?? 3000);
const source = createSource(
  process.env.SOURCE_ADDRESS ?? "https://api.carbonintensity.org.uk",
  process.env.ELEXON_ADDRESS ?? "https://data.elexon.co.uk/bmrs/api/v1",
);
const store = createStore(new DynamoDBClient({
  endpoint: "http://localhost:8000",
  region: "eu-west-2",
  // The local database wants a key but does not check it.
  credentials: { accessKeyId: "local", secretAccessKey: "local" },
}), "off-peak");

try {
  await store.prepare();
} catch (error) {
  console.error("The database is not answering. Start it with: docker compose up -d --wait");
  throw error;
}

const app = createApi(source, store);
app.use("*", serveStatic({ root: "dist" }));
serve({ fetch: app.fetch, port, hostname: "127.0.0.1" }, () => console.log(`Off-Peak is at http://localhost:${port}`));

collectOnSchedule(() => collect(source, store, Date.now()));
