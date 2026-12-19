import { randomBytes, randomUUID } from "node:crypto";
import { BatchGetCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { daysBetween } from "../../../lib/dates.ts";
import { MIN_MEMBERS } from "../../../lib/draw/draw.ts";
import {
  cleanText,
  groupIdOf,
  groupKey,
  memberKey,
  readGroup,
  readMyGroup,
  touchOpenGroup,
  transact,
  UserError,
  type Context,
  type MetaItem,
} from "./common.ts";
import { countGiftsReady, readMyGiftee } from "./draw.ts";

export interface Group {
  id: string;
  name: string;
  budget: number;
  status: string;
  isOrganiser: boolean;
}

export interface Invite {
  groupId: string;
  name: string;
  budget: number;
  isOpen: boolean;
  alreadyJoined: boolean;
}

export interface GroupDetails extends Group {
  /** Only sent to the organiser. */
  inviteCode: string | null;
  members: { id: string; name: string; isYou: boolean; isOrganiser: boolean }[];
  expectedMembers: number | null;
  /** Only the total. Who has and hasn't added one stays private. */
  wishlistCount: number;
  myWishlist: string[];
  myOffLimits: string[];
  /** Who the caller drew, or null before the draw. */
  myGiftee: {
    id: string;
    name: string;
    wishlist: string[];
    /** True if a dropout gave the caller a new person. */
    changed: boolean;
    /** Whether the caller has bought this person's gift. */
    bought: boolean;
  } | null;
  exchangeDate: string | null;
  /** A total with no names, sent only to the organiser and only after the draw. */
  giftsReady: number | null;
}

const MAX_BUDGET = 100_000;
const MAX_GROUPS = 50;
const MAX_MEMBERS = 200;

const toGroup = (meta: MetaItem, userId: string): Group => ({
  id: groupIdOf(meta.pk),
  name: meta.name,
  budget: meta.budget,
  status: meta.status,
  isOrganiser: meta.organiserId === userId,
});

const newMember = (pk: string, userId: string, displayName: string) => ({
  pk,
  sk: memberKey(userId),
  userId,
  displayName,
  wishlist: [],
  offLimits: [],
});

export async function createGroup(
  context: Context,
  args: { name?: unknown; budget?: unknown; displayName?: unknown; expectedMembers?: unknown },
): Promise<Group> {
  const { db, table, userId } = context;
  const name = cleanText(args.name, "Group name", 60);
  const displayName = cleanText(args.displayName, "Your name", 40);
  const budget = args.budget;
  if (typeof budget !== "number" || !Number.isInteger(budget) || budget < 1 || budget > MAX_BUDGET) {
    throw new UserError(`Budget must be a whole number from 1 to ${MAX_BUDGET}`);
  }
  const expectedMembers = args.expectedMembers ?? null;
  if (
    expectedMembers !== null &&
    (typeof expectedMembers !== "number" ||
      !Number.isInteger(expectedMembers) ||
      expectedMembers < MIN_MEMBERS ||
      expectedMembers > MAX_MEMBERS)
  ) {
    throw new UserError(`Expected people must be a whole number from ${MIN_MEMBERS} to ${MAX_MEMBERS}`);
  }
  await checkGroupLimit(context);

  const pk = groupKey(randomUUID());
  const meta: MetaItem & { sk: string } = {
    pk,
    sk: "META",
    name,
    budget,
    expectedMembers,
    status: "OPEN",
    organiserId: userId,
    inviteCode: randomBytes(12).toString("base64url"),
    version: 1,
  };
  // A transaction saves both items or neither, so no group exists without its organiser.
  await transact(db, [
    { Put: { TableName: table, Item: meta } },
    { Put: { TableName: table, Item: newMember(pk, userId, displayName) } },
  ]);
  return toGroup(meta, userId);
}

/** Partition keys of the user's groups. The byUser index only contains MEMBER items. */
async function myGroupKeys({ db, table, userId }: Context): Promise<string[]> {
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

async function checkGroupLimit(context: Context) {
  if ((await myGroupKeys(context)).length >= MAX_GROUPS) {
    throw new UserError(`You can be in at most ${MAX_GROUPS} groups`);
  }
}

export async function myGroups(context: Context): Promise<Group[]> {
  const { db, table, userId } = context;
  // BatchGet accepts at most 100 keys, and MAX_GROUPS keeps us well under that.
  let keys = (await myGroupKeys(context)).map((pk) => ({ pk, sk: "META" }));
  const groups: Group[] = [];
  while (keys.length > 0) {
    const result = await db.send(
      new BatchGetCommand({ RequestItems: { [table]: { Keys: keys } } }),
    );
    for (const item of result.Responses?.[table] ?? []) {
      groups.push(toGroup(item as MetaItem, userId));
    }
    // DynamoDB may hand some keys back when it is busy; ask again for those.
    keys = (result.UnprocessedKeys?.[table]?.Keys ?? []) as typeof keys;
  }
  return groups.sort((a, b) => a.name.localeCompare(b.name));
}

/** Finds the group behind an invite link. Knowing the code is what allows someone in. */
async function readInvitedGroup(context: Context, inviteCode: unknown) {
  if (typeof inviteCode === "string" && inviteCode) {
    const result = await context.db.send(
      new QueryCommand({
        TableName: context.table,
        IndexName: "byInvite",
        KeyConditionExpression: "inviteCode = :code",
        ExpressionAttributeValues: { ":code": inviteCode },
      }),
    );
    const pk = result.Items?.[0]?.pk as string | undefined;
    const group = pk && (await readGroup(context, pk));
    if (group) return group;
  }
  throw new UserError("This invite link isn't valid. Ask the organiser for a new one.");
}

/** What someone sees before joining: no member names. */
export async function viewInvite(
  context: Context,
  args: { inviteCode?: unknown },
): Promise<Invite> {
  const { meta, members } = await readInvitedGroup(context, args.inviteCode);
  return {
    groupId: groupIdOf(meta.pk),
    name: meta.name,
    budget: meta.budget,
    isOpen: meta.status === "OPEN",
    alreadyJoined: members.some((member) => member.userId === context.userId),
  };
}

export async function joinGroup(
  context: Context,
  args: { inviteCode?: unknown; displayName?: unknown },
): Promise<Group> {
  const { db, table, userId } = context;
  const { meta, members } = await readInvitedGroup(context, args.inviteCode);
  if (members.some((member) => member.userId === userId)) return toGroup(meta, userId);

  const displayName = cleanText(args.displayName, "Your name", 40);
  if (meta.status !== "OPEN") throw new UserError("Names have already been drawn for this group");
  if (members.length >= MAX_MEMBERS) throw new UserError("This group is full");
  if (members.some((m) => m.displayName.toLowerCase() === displayName.toLowerCase())) {
    throw new UserError("Someone in this group already uses that name. Try adding an initial.");
  }
  await checkGroupLimit(context);

  await transact(db, [
    touchOpenGroup(table, meta.pk),
    {
      Put: {
        TableName: table,
        Item: newMember(meta.pk, userId, displayName),
        ConditionExpression: "attribute_not_exists(pk)",
      },
    },
  ]);
  return toGroup(meta, userId);
}

/** Returns the caller's own lists and giftee. Nobody else's lists or matches are ever included. */
export async function groupDetails(
  context: Context,
  args: { groupId?: unknown },
): Promise<GroupDetails> {
  const { userId } = context;
  const { meta, members, me } = await readMyGroup(context, args.groupId);
  const group = toGroup(meta, userId);
  const drawn = meta.status !== "OPEN";
  return {
    ...group,
    inviteCode: group.isOrganiser ? meta.inviteCode : null,
    members: members
      .map((member) => ({
        id: member.userId,
        name: member.displayName,
        isYou: member.userId === userId,
        isOrganiser: member.userId === meta.organiserId,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    expectedMembers: meta.expectedMembers ?? null,
    wishlistCount: members.filter((member) => member.wishlist.length > 0).length,
    myWishlist: me.wishlist,
    // Leaves out anyone who has since been removed from the group.
    myOffLimits: me.offLimits.filter((id) => members.some((member) => member.userId === id)),
    myGiftee: drawn ? await readMyGiftee(context, meta.pk, members) : null,
    exchangeDate: meta.exchangeDate ?? null,
    giftsReady:
      drawn && group.isOrganiser ? await countGiftsReady(context, meta.pk, members) : null,
  };
}

/** Sets the day gifts are exchanged, or clears it with null. Allowed before and after the draw. */
export async function setExchangeDate(
  context: Context,
  args: { groupId?: unknown; date?: unknown },
): Promise<GroupDetails> {
  const { db, table, userId } = context;
  const { meta } = await readMyGroup(context, args.groupId);
  if (meta.organiserId !== userId) throw new UserError("Only the organiser can set the date");

  const date = args.date ?? null;
  if (date !== null) {
    // Twelve hours back, so it's never already "yesterday" in the organiser's time zone.
    const earliest = new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const days = typeof date === "string" ? daysBetween(earliest, date) : null;
    if (days === null) throw new UserError("Please pick a valid date");
    if (days < 0) throw new UserError("That date has already passed");
    if (days > 366) throw new UserError("Please pick a date within the next year");
  }

  await db.send(
    new UpdateCommand({
      TableName: table,
      Key: { pk: meta.pk, sk: "META" },
      UpdateExpression: "SET exchangeDate = :date",
      ConditionExpression: "attribute_exists(pk)",
      ExpressionAttributeValues: { ":date": date },
    }),
  );
  return groupDetails(context, args);
}
