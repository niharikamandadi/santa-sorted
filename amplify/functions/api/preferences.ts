import { UpdateCommand } from "@aws-sdk/lib-dynamodb";
import {
  cleanText,
  memberKey,
  readMyGroup,
  touchOpenGroup,
  transact,
  UserError,
  type Context,
} from "./common.ts";

const MAX_WISHES = 20;

const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** Wishlists stay editable after the draw, so a Santa always sees the latest one. */
export async function saveWishlist(
  context: Context,
  args: { groupId?: unknown; items?: unknown },
): Promise<string[]> {
  const { meta } = await readMyGroup(context, args.groupId);
  const items = asList(args.items).map((item) => cleanText(item, "Each wish", 200));
  if (items.length > MAX_WISHES) throw new UserError(`You can add at most ${MAX_WISHES} wishes`);

  await context.db.send(
    new UpdateCommand({
      TableName: context.table,
      Key: { pk: meta.pk, sk: memberKey(context.userId) },
      UpdateExpression: "SET wishlist = :items",
      // Without this, saving just after being removed would recreate half a member.
      ConditionExpression: "attribute_exists(pk)",
      ExpressionAttributeValues: { ":items": items },
    }),
  );
  return items;
}

/**
 * Replaces the caller's off-limits list. It is stored only on the person who
 * made it and never shown to anyone else; the draw applies it in both directions.
 */
export async function saveOffLimits(
  context: Context,
  args: { groupId?: unknown; memberIds?: unknown },
): Promise<string[]> {
  const { db, table, userId } = context;
  const { meta, members } = await readMyGroup(context, args.groupId);
  if (meta.status !== "OPEN") {
    throw new UserError("Names have already been drawn, so off-limits can't change");
  }
  const others = new Set(members.map((member) => member.userId).filter((id) => id !== userId));
  const chosen = [...new Set(asList(args.memberIds))];
  if (!chosen.every((id): id is string => typeof id === "string" && others.has(id))) {
    throw new UserError("You can only pick other people in this group");
  }

  await transact(db, [
    touchOpenGroup(table, meta.pk),
    {
      Update: {
        TableName: table,
        Key: { pk: meta.pk, sk: memberKey(userId) },
        UpdateExpression: "SET offLimits = :ids",
        ConditionExpression: "attribute_exists(pk)",
        ExpressionAttributeValues: { ":ids": chosen },
      },
    },
  ]);
  return chosen;
}
