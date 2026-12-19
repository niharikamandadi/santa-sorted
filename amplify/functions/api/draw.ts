import { GetCommand } from "@aws-sdk/lib-dynamodb";
import { drawNames, MIN_MEMBERS, type OffLimitPair } from "../../../lib/draw/draw.ts";
import { readMyGroup, transact, UserError, type Context, type MemberItem } from "./common.ts";
import { groupDetails, type GroupDetails } from "./groups.ts";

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

  const offLimits = members.flatMap((member) =>
    member.offLimits.map((other): OffLimitPair => [member.userId, other]),
  );
  const assignment = drawNames(members.map((member) => member.userId), offLimits);
  if (!assignment) {
    // Deliberately vague: naming the pairs would reveal people's private lists.
    throw new UserError(
      "No draw is possible because too many people are off-limits. Ask everyone to untick anyone they can, or invite more people.",
    );
  }

  // Saved only if nobody joined or changed their off-limits since we read the group.
  await transact(db, [
    {
      Update: {
        TableName: table,
        Key: { pk: meta.pk, sk: "META" },
        UpdateExpression: "SET #status = :drawn ADD version :one",
        ConditionExpression: "#status = :open AND version = :version",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: {
          ":drawn": "DRAWN",
          ":open": "OPEN",
          ":one": 1,
          ":version": meta.version,
        },
      },
    },
    {
      Put: {
        TableName: table,
        Item: { pk: meta.pk, sk: "DRAW", assignment: Object.fromEntries(assignment) },
      },
    },
  ]);
  return groupDetails(context, args);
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
      ProjectionExpression: "assignment.#me",
      ExpressionAttributeNames: { "#me": userId },
      ConsistentRead: true,
    }),
  );
  const gifteeId = result.Item?.assignment?.[userId];
  const giftee = members.find((member) => member.userId === gifteeId);
  return giftee ? { name: giftee.displayName, wishlist: giftee.wishlist } : null;
}
