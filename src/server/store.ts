import { CreateTableCommand, ResourceInUseException, waitUntilTableExists, type DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import type { Evening } from "../shared/evening.ts";
import { HALF_HOUR, type Forecast, type Outcome } from "../shared/forecast.ts";

/** A region's number, "national" for the whole of Great Britain, or "backup" for its wind and solar. */
type Area = number | "national" | "backup";

/**
 * One table holds four kinds of item:
 *   pk "forecast#9",   sk 1766156400000 (when it was collected)
 *   pk "evening",      sk 1766167200000 (6pm that day)
 *   pk "postcode#NG7", sk 0
 *   pk "outcomes",     sk 0
 */
export function createStore(client: DynamoDBClient, table: string) {
  const documents = DynamoDBDocumentClient.from(client);

  /** The last forecast collected by a given time. */
  async function latestForecast(area: Area, by = Number.MAX_SAFE_INTEGER): Promise<Forecast | null> {
    const { Items: [item] = [] } = await documents.send(new QueryCommand({
      TableName: table,
      KeyConditionExpression: "pk = :pk AND sk <= :by",
      ExpressionAttributeValues: { ":pk": `forecast#${area}`, ":by": by },
      ScanIndexForward: false,
      Limit: 1,
    }));
    if (!item) return null;
    return { collectedAt: item.sk, start: item.start, values: item.values, ...(item.mix && { mix: item.mix }), ...(area === "backup" && { backup: true }) };
  }

  return {
    latestForecast,

    /**
     * The forecast to go by: the area's own, or the backup if that reaches further.
     * The backup never does while the carbon forecast arrives as it should, because it covers tomorrow at most.
     */
    async usableForecast(area: Area, by?: number): Promise<Forecast | null> {
      const [own, backup] = await Promise.all([latestForecast(area, by), latestForecast("backup", by)]);
      return own && (!backup || end(own) >= end(backup)) ? own : backup;
    },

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

    async saveForecast(area: Area, { collectedAt, start, values, mix }: Forecast): Promise<void> {
      await documents.send(new PutCommand({
        TableName: table,
        Item: { pk: `forecast#${area}`, sk: collectedAt, start, values, ...(mix && { mix }) },
      }));
    },

    async saveEvening({ at, backup, result }: Evening): Promise<void> {
      await documents.send(new PutCommand({ TableName: table, Item: { pk: "evening", sk: at, backup, result } }));
    },

    /** Every evening in the accuracy record, newest first. */
    async evenings(): Promise<Evening[]> {
      const { Items = [] } = await documents.send(new QueryCommand({
        TableName: table,
        KeyConditionExpression: "pk = :pk",
        ExpressionAttributeValues: { ":pk": "evening" },
        ScanIndexForward: false,
      }));
      return Items.map(({ sk, backup, result }) => ({ at: sk, backup, result }));
    },

    /** Replaces the last day's outcomes. */
    async saveOutcomes(outcomes: Outcome[]): Promise<void> {
      await documents.send(new PutCommand({ TableName: table, Item: { pk: "outcomes", sk: 0, outcomes } }));
    },

    async outcomes(): Promise<Outcome[]> {
      const { Item } = await documents.send(new GetCommand({ TableName: table, Key: { pk: "outcomes", sk: 0 } }));
      return Item?.outcomes ?? [];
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

const end = ({ start, values }: Forecast) => start + values.length * HALF_HOUR;

export type Store = ReturnType<typeof createStore>;
