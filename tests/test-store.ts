import { randomUUID } from "node:crypto";
import type { TestContext } from "node:test";
import { DeleteTableCommand, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { createStore } from "../src/server/store.ts";

/** A store with a table of its own in the local database, removed afterwards. */
export async function testStore(t: TestContext) {
  const client = new DynamoDBClient({
    endpoint: "http://localhost:8000",
    region: "eu-west-2",
    credentials: { accessKeyId: "local", secretAccessKey: "local" },
  });
  const table = `test-${randomUUID()}`;
  const store = createStore(client, table);
  await store.prepare();
  t.after(async () => {
    await client.send(new DeleteTableCommand({ TableName: table }));
    client.destroy();
  });
  return { client, table, store };
}
