import { setTimeout as sleep } from "node:timers/promises";
import { TransactionCanceledException } from "@aws-sdk/client-dynamodb";
import {
  QueryCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
  type TransactWriteCommandInput,
} from "@aws-sdk/lib-dynamodb";

/** An error whose message is safe and useful to show in the app. */
export class UserError extends Error {}

export interface Context {
  db: DynamoDBDocumentClient;
  table: string;
  /** Always taken from the verified login token, never from the request. */
  userId: string;
}

export interface MetaItem {
  pk: string;
  name: string;
  budget: number;
  /** How many people the organiser expects, if they said. Missing on older groups. */
  expectedMembers?: number | null;
  /** When gifts are exchanged, as YYYY-MM-DD. */
  exchangeDate?: string | null;
  /** OPEN until the draw; after that, joining and off-limits edits are locked. */
  status: string;
  organiserId: string;
  inviteCode: string;
  version: number;
}

export interface MemberItem {
  pk: string;
  sk: string;
  userId: string;
  displayName: string;
  wishlist: string[];
  offLimits: string[];
  /** The giftee this person has bought for. Counts only while they are still the giftee. */
  boughtFor?: string | null;
}

export const groupKey = (groupId: string) => `GROUP#${groupId}`;
export const groupIdOf = (pk: string) => pk.slice(groupKey("").length);
/** Chats are kept apart from the group's own items, so loading a group never reads them. */
export const chatKey = (groupPk: string, santa: string, giftee: string) => ({
  pk: `CHAT#${groupIdOf(groupPk)}`,
  sk: `${santa}#${giftee}`,
});
export const memberKey = (userId: string) => `MEMBER#${userId}`;

export function cleanText(value: unknown, label: string, maxLength: number): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new UserError(`${label} is required`);
  if (text.length > maxLength) {
    throw new UserError(`${label} must be ${maxLength} characters or fewer`);
  }
  return text;
}

/** Reads a group and its members without checking who is asking. Null if there's no such group. */
export async function readGroup({ db, table }: Context, pk: string) {
  let meta: MetaItem | undefined;
  const members: MemberItem[] = [];
  let ExclusiveStartKey: Record<string, unknown> | undefined;
  do {
    const page = await db.send(
      new QueryCommand({
        TableName: table,
        KeyConditionExpression: "pk = :pk",
        ExpressionAttributeValues: { ":pk": pk },
        ConsistentRead: true,
        ExclusiveStartKey,
      }),
    );
    for (const item of page.Items ?? []) {
      if (item.sk === "META") meta = item as MetaItem;
      else if (item.sk.startsWith(memberKey(""))) members.push(item as MemberItem);
    }
    ExclusiveStartKey = page.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return meta ? { meta, members } : null;
}

/** Reads a group for one of its members. Outsiders can't tell whether it exists. */
export async function readMyGroup(context: Context, groupId: unknown) {
  const group =
    typeof groupId === "string" && groupId ? await readGroup(context, groupKey(groupId)) : null;
  const me = group?.members.find((member) => member.userId === context.userId);
  if (!group || !me) throw new UserError("Group not found");
  return { ...group, me };
}

/**
 * For use in a transaction: goes ahead only if the draw hasn't happened, and
 * bumps the version so that a draw already in progress notices the change.
 */
export const touchOpenGroup = (table: string, pk: string) => ({
  Update: {
    TableName: table,
    Key: { pk, sk: "META" },
    UpdateExpression: "ADD version :one",
    ConditionExpression: "#status = :open",
    ExpressionAttributeNames: { "#status": "status" },
    ExpressionAttributeValues: { ":one": 1, ":open": "OPEN" },
  },
});

const MAX_ATTEMPTS = 8;

/**
 * Runs a transaction. DynamoDB cancels one of two transactions that touch the
 * same item at once, which happens when many people join together, so those are retried.
 */
export async function transact(
  db: DynamoDBDocumentClient,
  TransactItems: TransactWriteCommandInput["TransactItems"],
) {
  for (let attempt = 1; ; attempt++) {
    try {
      await db.send(new TransactWriteCommand({ TransactItems }));
      return;
    } catch (error) {
      if (!(error instanceof TransactionCanceledException)) throw error;
      const codes = error.CancellationReasons?.map((reason) => reason.Code) ?? [];
      if (codes.includes("ConditionalCheckFailed")) {
        throw new UserError("The group has just changed. Please refresh and try again.");
      }
      if (!codes.includes("TransactionConflict") || attempt === MAX_ATTEMPTS) throw error;
      // A random wait stops the same transactions from colliding again.
      await sleep(Math.random() * Math.min(1_000, 50 * 2 ** attempt));
    }
  }
}
