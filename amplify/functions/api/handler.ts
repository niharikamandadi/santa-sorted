import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { createGroup, myGroups, UserError, type Context } from "./groups.ts";

/** What Amplify's API sends to the Lambda for each request. */
export interface ApiEvent {
  fieldName: string;
  arguments: Record<string, unknown>;
  identity?: { sub?: string } | null;
}

// Created once and reused while this Lambda instance stays warm.
const db = DynamoDBDocumentClient.from(new DynamoDBClient());

export const handler = (event: ApiEvent) =>
  handleRequest(event, db, process.env.TABLE_NAME!);

export async function handleRequest(
  event: ApiEvent,
  client: DynamoDBDocumentClient,
  table: string,
) {
  const userId = event.identity?.sub;
  if (!userId) throw new Error("Please sign in");
  const context: Context = { db: client, table, userId };

  try {
    switch (event.fieldName) {
      case "createGroup":
        return await createGroup(context, event.arguments);
      case "myGroups":
        return await myGroups(context);
      default:
        throw new Error(`Unknown operation ${event.fieldName}`);
    }
  } catch (error) {
    if (error instanceof UserError) throw error;
    // Keep the details in the private logs rather than sending them to the browser.
    console.error(error);
    throw new Error("Something went wrong. Please try again.");
  }
}
