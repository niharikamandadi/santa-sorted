import { GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import {
  drawNames,
  MIN_MEMBERS,
  repairAfterDropout,
  type Assignment,
  type OffLimitPair,
} from "../../../lib/draw/draw.ts";
import {
  chatKey,
  memberKey,
  readMyGroup,
  transact,
  UserError,
  type Context,
  type MemberItem,
  type MetaItem,
} from "./common.ts";
import { groupDetails, type GroupDetails } from "./groups.ts";

/** With only 2 people left, each would know exactly who has them. */
const MIN_AFTER_DROPOUT = 3;

const offLimitPairs = (members: MemberItem[]) =>
  members.flatMap((member) =>
    member.offLimits.map((other): OffLimitPair => [member.userId, other]),
  );

/** For use in a transaction: goes ahead only if the group is exactly as we read it. */
const updateIfUnchanged = (table: string, meta: MetaItem, status: string) => ({
  Update: {
    TableName: table,
    Key: { pk: meta.pk, sk: "META" },
    UpdateExpression: "SET #status = :status ADD version :one",
    ConditionExpression: "version = :version",
    ExpressionAttributeNames: { "#status": "status" },
    ExpressionAttributeValues: { ":status": status, ":one": 1, ":version": meta.version },
  },
});

/** `changed` lists everyone whose giftee was swapped after a dropout. */
const putDraw = (table: string, pk: string, assignment: Assignment, changed: string[]) => ({
  Put: {
    TableName: table,
    Item: {
      pk,
      sk: "DRAW",
      assignment: Object.fromEntries(assignment),
      changed: Object.fromEntries(changed.map((id) => [id, true])),
    },
  },
});

/** The whole draw, giver -> receiver. For use inside the server only. */
export async function readAssignment({ db, table }: Context, pk: string): Promise<Assignment> {
  const saved = await db.send(
    new GetCommand({ TableName: table, Key: { pk, sk: "DRAW" }, ConsistentRead: true }),
  );
  return new Map(Object.entries(saved.Item?.assignment ?? {}));
}

/** Draws names for the whole group. The organiser starts it but learns only their own giftee. */
export async function runDraw(
  context: Context,
  args: { groupId?: unknown },
): Promise<GroupDetails> {
  const { db, table, userId } = context;
  const { meta, members } = await readMyGroup(context, args.groupId);
  if (meta.organiserId !== userId) throw new UserError("Only the organiser can draw names");
  if (meta.status !== "OPEN") throw new UserError("Names have already been drawn");
  if (members.length < MIN_MEMBERS) {
    throw new UserError(`You need at least ${MIN_MEMBERS} people to draw names`);
  }

  const assignment = drawNames(members.map((member) => member.userId), offLimitPairs(members));
  if (!assignment) {
    // Deliberately vague: naming the pairs would reveal people's private lists.
    throw new UserError(
      "No draw is possible because too many people are off-limits. Ask everyone to untick anyone they can, or invite more people.",
    );
  }

  // Saved only if nobody joined or changed their off-limits since we read the group.
  await transact(db, [
    updateIfUnchanged(table, meta, "DRAWN"),
    putDraw(table, meta.pk, assignment, []),
  ]);
  return groupDetails(context, args);
}

/**
 * Removes someone who has dropped out. After the draw, it also re-matches as
 * few people as possible. The organiser isn't told whose match changed.
 */
export async function removeMember(
  context: Context,
  args: { groupId?: unknown; memberId?: unknown },
): Promise<GroupDetails> {
  const { db, table, userId } = context;
  const { meta, members } = await readMyGroup(context, args.groupId);
  if (meta.organiserId !== userId) throw new UserError("Only the organiser can remove people");
  if (args.memberId === userId) throw new UserError("The organiser can't be removed");
  const leaver = members.find((member) => member.userId === args.memberId);
  if (!leaver) throw new UserError("That person isn't in this group");

  const items: Parameters<typeof transact>[1] = [
    updateIfUnchanged(table, meta, meta.status),
    { Delete: { TableName: table, Key: { pk: meta.pk, sk: memberKey(leaver.userId) } } },
  ];
  if (meta.status !== "OPEN") {
    if (members.length - 1 < MIN_AFTER_DROPOUT) {
      throw new UserError(`At least ${MIN_AFTER_DROPOUT} people must stay after names are drawn`);
    }
    const saved = await db.send(
      new GetCommand({ TableName: table, Key: { pk: meta.pk, sk: "DRAW" }, ConsistentRead: true }),
    );
    const current: Assignment = new Map(Object.entries(saved.Item!.assignment));
    const repair = repairAfterDropout(current, leaver.userId, offLimitPairs(members));
    if (!repair) {
      throw new UserError(
        "Nobody can be re-matched without breaking someone's off-limits. You'd need to start a new group.",
      );
    }
    const alreadyChanged = Object.keys(saved.Item!.changed ?? {});
    const changed = [...alreadyChanged, ...repair.changedGivers].filter((id) => id !== leaver.userId);
    items.push(putDraw(table, meta.pk, repair.assignment, changed));
    // Chats between people who are no longer matched are deleted for good.
    for (const giver of [...repair.changedGivers, leaver.userId]) {
      const Key = chatKey(meta.pk, giver, current.get(giver)!);
      items.push({ Delete: { TableName: table, Key } });
    }
  }
  await transact(db, items);
  return groupDetails(context, args);
}

/**
 * Records whether the caller has bought their gift. The caller says who they
 * bought for, so if their match changed a moment ago, the old gift isn't counted
 * towards the new person.
 */
export async function setGiftBought(
  context: Context,
  args: { groupId?: unknown; gifteeId?: unknown; bought?: unknown },
): Promise<GroupDetails> {
  const { db, table, userId } = context;
  const { meta, members } = await readMyGroup(context, args.groupId);
  if (meta.status === "OPEN") throw new UserError("Names haven't been drawn yet");
  const giftee = await readMyGiftee(context, meta.pk, members);
  if (!giftee || giftee.id !== args.gifteeId) {
    throw new UserError("Your match has changed. Please refresh to see your new person.");
  }

  await db.send(
    new UpdateCommand({
      TableName: table,
      Key: { pk: meta.pk, sk: memberKey(userId) },
      UpdateExpression: "SET boughtFor = :giftee",
      ConditionExpression: "attribute_exists(pk)",
      ExpressionAttributeValues: { ":giftee": args.bought === true ? giftee.id : null },
    }),
  );
  return groupDetails(context, args);
}

/** How many people have bought for their current giftee. Only ever sent to the organiser. */
export async function countGiftsReady(context: Context, pk: string, members: MemberItem[]) {
  const assignment = await readAssignment(context, pk);
  return members.filter((m) => m.boughtFor && m.boughtFor === assignment.get(m.userId)).length;
}

/** The person the caller drew. Reads only the caller's own entry from the saved draw. */
export async function readMyGiftee(
  { db, table, userId }: Context,
  pk: string,
  members: MemberItem[],
) {
  const result = await db.send(
    new GetCommand({
      TableName: table,
      Key: { pk, sk: "DRAW" },
      ProjectionExpression: "assignment.#me, changed.#me",
      ExpressionAttributeNames: { "#me": userId },
      ConsistentRead: true,
    }),
  );
  const gifteeId = result.Item?.assignment?.[userId];
  const giftee = members.find((member) => member.userId === gifteeId);
  return giftee
    ? {
        id: giftee.userId,
        name: giftee.displayName,
        wishlist: giftee.wishlist,
        changed: result.Item?.changed?.[userId] === true,
        bought: members.some((m) => m.userId === userId && m.boughtFor === giftee.userId),
      }
    : null;
}
