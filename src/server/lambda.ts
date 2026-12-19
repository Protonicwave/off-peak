import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { handle } from "@hono/aws-lambda";
import { serveStatic } from "@hono/node-server/serve-static";
import { createApi } from "./api.ts";
import { collect } from "./collector.ts";
import { createSource } from "./source.ts";
import { createStore } from "./store.ts";

const source = createSource(process.env.SOURCE_ADDRESS!, process.env.ELEXON_ADDRESS!);
const store = createStore(new DynamoDBClient(), process.env.TABLE!);

const app = createApi(source, store);
app.use("*", serveStatic({ root: "dist" }));

/** Answers visitors, with both the page and its API. */
export const web = handle(app);

/** Runs on a schedule. Failing makes Lambda try again after one minute, then after two more. */
export async function collector(): Promise<void> {
  if (!(await collect(source, store, Date.now()))) throw new Error("Not every forecast was collected");
}
