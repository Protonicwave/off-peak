import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { LambdaContext, LambdaEvent } from "@hono/aws-lambda";
import { fakeSource, NOW } from "./fake-source.ts";
import { testStore } from "./test-store.ts";

/** Loads the functions as Lambda would, with their settings in the environment and the built page beside them. */
async function load(t: TestContext) {
  const { fake, address } = await fakeSource(t);
  const { table, store } = await testStore(t);
  const folder = await mkdtemp(join(tmpdir(), "off-peak-"));
  await mkdir(join(folder, "dist"));
  await writeFile(join(folder, "dist", "index.html"), "<title>Off-Peak</title>");
  await writeFile(join(folder, "dist", "font.woff2"), Buffer.from([0, 255, 128]));
  const before = process.cwd();
  process.chdir(folder);
  t.after(async () => {
    process.chdir(before);
    await rm(folder, { recursive: true });
  });
  Object.assign(process.env, {
    TABLE: table,
    SOURCE_ADDRESS: address,
    ELEXON_ADDRESS: address,
    AWS_ENDPOINT_URL_DYNAMODB: "http://localhost:8000",
    AWS_REGION: "eu-west-2",
    AWS_ACCESS_KEY_ID: "local",
    AWS_SECRET_ACCESS_KEY: "local",
  });
  const { web, collector } = await import("../src/server/lambda.ts");
  /** Asks for a path in the shape that a function's web address sends. */
  const get = (path: string) => web({
    version: "2.0",
    rawPath: path,
    rawQueryString: "",
    headers: { host: "example.com" },
    requestContext: { http: { method: "GET", path }, domainName: "example.com" },
    isBase64Encoded: false,
  } as unknown as LambdaEvent, {} as LambdaContext);
  return { fake, store, collector, get };
}

test("collects on Lambda, serves the page and its forecasts, and fails so that Lambda tries again", async (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const { fake, store, collector, get } = await load(t);

  fake.answer(503, () => ({}));
  await assert.rejects(collector(), /Not every forecast/);
  assert.equal((await get("/api/forecasts/9")).statusCode, 503);

  fake.healthy(96);
  await collector();
  const forecast = await get("/api/forecasts/9");
  assert.equal(forecast.statusCode, 200);
  assert.deepEqual(JSON.parse(forecast.body), await store.latestForecast(9));

  const page = await get("/");
  assert.match(page.body, /Off-Peak/);
  const font = await get("/font.woff2");
  assert.equal(font.isBase64Encoded, true);
  assert.deepEqual([...Buffer.from(font.body, "base64")], [0, 255, 128]);
});
