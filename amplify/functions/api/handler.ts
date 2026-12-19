import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { myChats, sendMessage } from "./chat.ts";
import { UserError, type Context } from "./common.ts";
import { removeMember, runDraw, setGiftBought } from "./draw.ts";
import { createGroup, groupDetails, joinGroup, myGroups, setExchangeDate, viewInvite } from "./groups.ts";
import { saveOffLimits, saveWishlist } from "./preferences.ts";

/** What Amplify's API sends to the Lambda for each request. */
export interface ApiEvent {
  fieldName: string;
  arguments: Record<string, unknown>;
  identity?: { sub?: string } | null;
}

/** Every operation the API offers. The names match amplify/data/resource.ts. */
const operations = new Map<
  string,
  (context: Context, args: Record<string, unknown>) => Promise<unknown>
>(
  Object.entries({
    createGroup,
    myGroups,
    viewInvite,
    joinGroup,
    groupDetails,
    saveWishlist,
    saveOffLimits,
    runDraw,
    removeMember,
    setGiftBought,
    setExchangeDate,
    myChats,
    sendMessage,
  }),
);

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

  try {
    const operation = operations.get(event.fieldName);
    if (!operation) throw new Error(`Unknown operation ${event.fieldName}`);
    return await operation({ db: client, table, userId }, event.arguments);
  } catch (error) {
    if (error instanceof UserError) throw error;
    // Keep the details in the private logs rather than sending them to the browser.
    console.error(error);
    throw new Error("Something went wrong. Please try again.");
  }
}
