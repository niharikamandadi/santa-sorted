import { setTimeout as sleep } from "node:timers/promises";
import { CreateTableCommand, DynamoDBClient, ListTablesCommand } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import DynamoDbLocal from "dynamodb-local";

const DEFAULT_PORT = 8123;
export const TABLE = "test";

/** Starts Amazon's offline DynamoDB (needs Java) with the same table as backend.ts. */
export async function startTestTable(port = DEFAULT_PORT) {
  const server = await DynamoDbLocal.launch(port, null, []);
  // Fake credentials and a localhost address: these tests can never reach AWS.
  const client = new DynamoDBClient({
    endpoint: `http://127.0.0.1:${port}`,
    region: "local",
    credentials: { accessKeyId: "local", secretAccessKey: "local" },
    maxAttempts: 1,
  });
  const stop = () => {
    client.destroy();
    DynamoDbLocal.stopChild(server);
  };
  const index = (IndexName: string, AttributeName: string) => ({
    IndexName,
    KeySchema: [{ AttributeName, KeyType: "HASH" as const }],
    Projection: { ProjectionType: "KEYS_ONLY" as const },
  });
  try {
    await waitUntilReady(client);
    await client.send(
      new CreateTableCommand({
        TableName: TABLE,
        BillingMode: "PAY_PER_REQUEST",
        AttributeDefinitions: ["pk", "sk", "userId", "inviteCode"].map((AttributeName) => ({
          AttributeName,
          AttributeType: "S" as const,
        })),
        KeySchema: [
          { AttributeName: "pk", KeyType: "HASH" },
          { AttributeName: "sk", KeyType: "RANGE" },
        ],
        GlobalSecondaryIndexes: [index("byUser", "userId"), index("byInvite", "inviteCode")],
      }),
    );
  } catch (error) {
    stop(); // otherwise Java keeps running and the test run never ends
    throw error;
  }
  return { db: DynamoDBDocumentClient.from(client), stop };
}

/** Java can take many seconds to start, especially the first time. */
async function waitUntilReady(client: DynamoDBClient) {
  const deadline = Date.now() + 60_000;
  while (true) {
    try {
      await client.send(new ListTablesCommand());
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await sleep(250);
    }
  }
}
