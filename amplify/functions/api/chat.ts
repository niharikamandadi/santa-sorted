import { randomUUID } from "node:crypto";
import { GetCommand } from "@aws-sdk/lib-dynamodb";
import { chatKey, cleanText, readMyGroup, transact, UserError, type Context } from "./common.ts";
import { readAssignment } from "./draw.ts";

// There is one saved chat per Santa and giftee pair. Messages are stored as
// from "santa" or "giftee", never with a name or id. They have no times either,
// because when a message was sent could help someone guess who their Santa is.

interface SavedChat {
  /** Random, so it says nothing about who is in the chat. */
  chatId: string;
  messages: { from: "santa" | "giftee"; text: string }[];
}

export interface Message {
  fromMe: boolean;
  text: string;
}

export interface MyChats {
  /** What I've said to the person I drew, and their replies. */
  withGiftee: Message[];
  /** My Secret Santa's messages. Null until they write first. */
  withSanta: { chatId: string; messages: Message[] } | null;
}

const MAX_LENGTH = 300;
const MAX_MESSAGES = 100;

/** Works out who the caller's giftee and Santa are. The result must never leave the server. */
async function readMyPairs(context: Context, groupId: unknown) {
  const { meta } = await readMyGroup(context, groupId);
  if (meta.status === "OPEN") throw new UserError("Chat opens once names are drawn");
  const { userId } = context;
  const assignment = await readAssignment(context, meta.pk);
  const giftee = assignment.get(userId);
  const santa = [...assignment].find(([, receiver]) => receiver === userId)?.[0];
  if (!giftee || !santa) throw new Error("Member is missing from the draw");
  return {
    meta,
    giftee,
    gifteeChatKey: chatKey(meta.pk, userId, giftee),
    santaChatKey: chatKey(meta.pk, santa, userId),
  };
}

async function readChat({ db, table }: Context, Key: Record<string, string>) {
  const result = await db.send(new GetCommand({ TableName: table, Key, ConsistentRead: true }));
  return result.Item as SavedChat | undefined;
}

/** The caller's own two chats. Nobody else, including the organiser, can ask for them. */
export async function myChats(
  context: Context,
  args: { groupId?: unknown },
): Promise<MyChats> {
  const { gifteeChatKey, santaChatKey } = await readMyPairs(context, args.groupId);
  const [giftee, santa] = await Promise.all([
    readChat(context, gifteeChatKey),
    readChat(context, santaChatKey),
  ]);
  const view = (chat: SavedChat, me: "santa" | "giftee") =>
    chat.messages.map(({ from, text }) => ({ fromMe: from === me, text }));
  return {
    withGiftee: giftee ? view(giftee, "santa") : [],
    withSanta: santa ? { chatId: santa.chatId, messages: view(santa, "giftee") } : null,
  };
}

/**
 * Sends to the caller's giftee (pass gifteeId) or replies to their Santa (pass
 * chatId). Both prove which person the page was showing, so a page left open
 * from before a re-match can't send a message to somebody new.
 */
export async function sendMessage(
  context: Context,
  args: { groupId?: unknown; gifteeId?: unknown; chatId?: unknown; text?: unknown },
): Promise<MyChats> {
  const { db, table } = context;
  const text = cleanText(args.text, "Message", MAX_LENGTH);
  const { meta, giftee, gifteeChatKey, santaChatKey } = await readMyPairs(context, args.groupId);

  const isReply = args.chatId != null;
  const Key = isReply ? santaChatKey : gifteeChatKey;
  const chat = await readChat(context, Key);
  if (isReply ? chat?.chatId !== args.chatId : giftee !== args.gifteeId) {
    throw new UserError("This chat has ended. Please refresh the page.");
  }
  if (chat && chat.messages.length >= MAX_MESSAGES) {
    throw new UserError(`This chat is full (${MAX_MESSAGES} messages)`);
  }

  await transact(db, [
    {
      // Refuses the message if a re-match happened since we read the draw.
      ConditionCheck: {
        TableName: table,
        Key: { pk: meta.pk, sk: "META" },
        ConditionExpression: "version = :version",
        ExpressionAttributeValues: { ":version": meta.version },
      },
    },
    {
      Update: {
        TableName: table,
        Key,
        UpdateExpression:
          "SET chatId = if_not_exists(chatId, :id), messages = list_append(if_not_exists(messages, :none), :new)",
        ExpressionAttributeValues: {
          ":id": randomUUID(),
          ":none": [],
          ":new": [{ from: isReply ? "giftee" : "santa", text }],
        },
      },
    },
  ]);
  return myChats(context, args);
}
