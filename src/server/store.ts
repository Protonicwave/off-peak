import { CreateTableCommand, ResourceInUseException, waitUntilTableExists, type DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import type { Forecast } from "../shared/forecast.ts";

/** A region's number, or "national" for the whole of Great Britain. */
export type Area = number | "national";

/**
 * One table holds two kinds of item:
 *   pk "forecast#9",   sk 1766156400000 (when it was collected)
 *   pk "postcode#NG7", sk 0
 */
export function createStore(client: DynamoDBClient, table: string) {
  const documents = DynamoDBDocumentClient.from(client);

  return {
    async prepare(): Promise<void> {
      try {
        await client.send(new CreateTableCommand({
          TableName: table,
          BillingMode: "PAY_PER_REQUEST",
          AttributeDefinitions: [{ AttributeName: "pk", AttributeType: "S" }, { AttributeName: "sk", AttributeType: "N" }],
          KeySchema: [{ AttributeName: "pk", KeyType: "HASH" }, { AttributeName: "sk", KeyType: "RANGE" }],
        }));
      } catch (error) {
        if (!(error instanceof ResourceInUseException)) throw error;
      }
      await waitUntilTableExists({ client, maxWaitTime: 30 }, { TableName: table });
    },

    async saveForecast(area: Area, { collectedAt, start, values }: Forecast): Promise<void> {
      await documents.send(new PutCommand({
        TableName: table,
        Item: { pk: `forecast#${area}`, sk: collectedAt, start, values },
      }));
    },

    async latestForecast(area: Area): Promise<Forecast | null> {
      const { Items: [item] = [] } = await documents.send(new QueryCommand({
        TableName: table,
        KeyConditionExpression: "pk = :pk",
        ExpressionAttributeValues: { ":pk": `forecast#${area}` },
        ScanIndexForward: false,
        Limit: 1,
      }));
      return item ? { collectedAt: item.sk, start: item.start, values: item.values } : null;
    },

    async saveRegionOf(outward: string, region: number): Promise<void> {
      await documents.send(new PutCommand({ TableName: table, Item: { pk: `postcode#${outward}`, sk: 0, region } }));
    },

    async regionOf(outward: string): Promise<number | null> {
      const { Item } = await documents.send(new GetCommand({ TableName: table, Key: { pk: `postcode#${outward}`, sk: 0 } }));
      return Item?.region ?? null;
    },
  };
}

export type Store = ReturnType<typeof createStore>;
