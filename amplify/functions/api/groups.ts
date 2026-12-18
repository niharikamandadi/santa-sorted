import { randomBytes, randomUUID } from "node:crypto";
import {
  BatchGetCommand,
  QueryCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
} from "@aws-sdk/lib-dynamodb";

/** An error whose message is safe and useful to show in the app. */
export class UserError extends Error {}

export interface Context {
  db: DynamoDBDocumentClient;
  table: string;
  /** Always taken from the verified login token, never from the request. */
  userId: string;
}

export interface Group {
  id: string;
  name: string;
  budget: number;
  status: string;
  isOrganiser: boolean;
}

const MAX_BUDGET = 100_000;
const MAX_GROUPS = 50;

const groupKey = (groupId: string) => `GROUP#${groupId}`;

function cleanText(value: unknown, label: string, maxLength: number): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new UserError(`${label} is required`);
  if (text.length > maxLength) {
    throw new UserError(`${label} must be ${maxLength} characters or fewer`);
  }
  return text;
}

export async function createGroup(
  { db, table, userId }: Context,
  args: { name?: unknown; budget?: unknown; displayName?: unknown },
): Promise<Group> {
  const name = cleanText(args.name, "Group name", 60);
  const displayName = cleanText(args.displayName, "Your name", 40);
  const budget = args.budget;
  if (typeof budget !== "number" || !Number.isInteger(budget) || budget < 1 || budget > MAX_BUDGET) {
    throw new UserError(`Budget must be a whole number from 1 to ${MAX_BUDGET}`);
  }
  if ((await myGroupIds({ db, table, userId })).length >= MAX_GROUPS) {
    throw new UserError(`You can be in at most ${MAX_GROUPS} groups`);
  }

  const id = randomUUID();
  const status = "OPEN";
  // A transaction saves both items or neither, so no group exists without its organiser.
  await db.send(
    new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table,
            Item: {
              pk: groupKey(id),
              sk: "META",
              name,
              budget,
              status,
              organiserId: userId,
              inviteCode: randomBytes(12).toString("base64url"),
              version: 1,
            },
          },
        },
        {
          Put: {
            TableName: table,
            Item: {
              pk: groupKey(id),
              sk: `MEMBER#${userId}`,
              userId,
              displayName,
              wishlist: [],
              offLimits: [],
            },
          },
        },
      ],
    }),
  );
  return { id, name, budget, status, isOrganiser: true };
}

/** Partition keys of the user's groups. The byUser index only contains MEMBER items. */
async function myGroupIds({ db, table, userId }: Context): Promise<string[]> {
  const result = await db.send(
    new QueryCommand({
      TableName: table,
      IndexName: "byUser",
      KeyConditionExpression: "userId = :userId",
      ExpressionAttributeValues: { ":userId": userId },
    }),
  );
  return (result.Items ?? []).map((item) => item.pk as string);
}

export async function myGroups(context: Context): Promise<Group[]> {
  const { db, table, userId } = context;
  // BatchGet accepts at most 100 keys, and MAX_GROUPS keeps us well under that.
  let keys = (await myGroupIds(context)).map((pk) => ({ pk, sk: "META" }));
  const groups: Group[] = [];
  while (keys.length > 0) {
    const result = await db.send(
      new BatchGetCommand({ RequestItems: { [table]: { Keys: keys } } }),
    );
    for (const item of result.Responses?.[table] ?? []) {
      groups.push({
        id: (item.pk as string).slice(groupKey("").length),
        name: item.name,
        budget: item.budget,
        status: item.status,
        isOrganiser: item.organiserId === userId,
      });
    }
    // DynamoDB may hand some keys back when it is busy; ask again for those.
    keys = (result.UnprocessedKeys?.[table]?.Keys ?? []) as typeof keys;
  }
  return groups.sort((a, b) => a.name.localeCompare(b.name));
}
