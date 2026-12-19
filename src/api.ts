import { generateClient } from "aws-amplify/data";
import type { Schema } from "../amplify/data/resource";
import type { Message, MyChats } from "../amplify/functions/api/chat";
import type { Group, GroupDetails, Invite } from "../amplify/functions/api/groups";

export type { Group, GroupDetails, Invite, Message, MyChats };

// Created on first use, because Amplify must be configured before this runs.
let cached: ReturnType<typeof generateClient<Schema>> | undefined;
const client = () => (cached ??= generateClient<Schema>());

/**
 * Amplify returns errors instead of throwing them; this turns them back into
 * exceptions. T is stated by the caller because Amplify's own inferred field
 * types come out too loose to use with this schema.
 */
function unwrap<T>({ data, errors }: { data: unknown; errors?: { message: string }[] }): T {
  if (errors?.length) throw new Error(errors[0]!.message);
  if (data == null) throw new Error("No response from the server. Please try again.");
  return data as T;
}

export async function myGroups(): Promise<Group[]> {
  return unwrap<Group[]>(await client().queries.myGroups());
}

export async function createGroup(input: {
  name: string;
  budget: number;
  displayName: string;
  expectedMembers?: number;
}): Promise<Group> {
  return unwrap<Group>(await client().mutations.createGroup(input));
}

export async function viewInvite(inviteCode: string): Promise<Invite> {
  return unwrap<Invite>(await client().queries.viewInvite({ inviteCode }));
}

export async function joinGroup(inviteCode: string, displayName: string): Promise<Group> {
  return unwrap<Group>(await client().mutations.joinGroup({ inviteCode, displayName }));
}

export async function groupDetails(groupId: string): Promise<GroupDetails> {
  return unwrap<GroupDetails>(await client().queries.groupDetails({ groupId }));
}

export async function saveWishlist(groupId: string, items: string[]): Promise<string[]> {
  return unwrap<string[]>(await client().mutations.saveWishlist({ groupId, items }));
}

export async function saveOffLimits(groupId: string, memberIds: string[]): Promise<string[]> {
  return unwrap<string[]>(await client().mutations.saveOffLimits({ groupId, memberIds }));
}

export async function runDraw(groupId: string): Promise<GroupDetails> {
  return unwrap<GroupDetails>(await client().mutations.runDraw({ groupId }));
}

export async function removeMember(groupId: string, memberId: string): Promise<GroupDetails> {
  return unwrap<GroupDetails>(await client().mutations.removeMember({ groupId, memberId }));
}

export async function setGiftBought(
  groupId: string,
  gifteeId: string,
  bought: boolean,
): Promise<GroupDetails> {
  return unwrap<GroupDetails>(
    await client().mutations.setGiftBought({ groupId, gifteeId, bought }),
  );
}

/** A null date clears it. */
export async function setExchangeDate(groupId: string, date: string | null): Promise<GroupDetails> {
  return unwrap<GroupDetails>(await client().mutations.setExchangeDate({ groupId, date }));
}

export async function myChats(groupId: string): Promise<MyChats> {
  return unwrap<MyChats>(await client().queries.myChats({ groupId }));
}

/** Give gifteeId to write to your giftee, or chatId to reply to your Santa. */
export async function sendMessage(
  groupId: string,
  to: { gifteeId: string } | { chatId: string },
  text: string,
): Promise<MyChats> {
  return unwrap<MyChats>(await client().mutations.sendMessage({ groupId, ...to, text }));
}
