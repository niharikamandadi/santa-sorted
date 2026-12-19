import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { QueryCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import type { MyChats } from "./chat.ts";
import type { Context } from "./common.ts";
import type { Group, GroupDetails } from "./groups.ts";
import { handleRequest } from "./handler.ts";
import { startTestTable, TABLE } from "./testTable.ts";

let local: Awaited<ReturnType<typeof startTestTable>>;
before(async () => {
  local = await startTestTable(8124);
});
after(() => local?.stop());

const call = (user: string, fieldName: string, args: object, db: Context["db"] = local.db) =>
  handleRequest({ fieldName, arguments: { ...args }, identity: { sub: user } }, db, TABLE);

// Ids and names are different and distinctive, so a leak of either is easy to spot.
const NAMES: Record<string, string> = {
  "id-org": "Omana", "id-1": "Ashwini", "id-2": "Bhavana", "id-3": "Chandrika", "id-4": "Devika",
};
const everyone = Object.keys(NAMES);

/** A drawn group of five, plus shortcuts for using it. */
async function drawnGroup() {
  const { id: groupId } = (await call("id-org", "createGroup", {
    name: "Block B", budget: 500, displayName: NAMES["id-org"],
  })) as Group;
  const details = async (user: string) =>
    (await call(user, "groupDetails", { groupId })) as GroupDetails;
  const { inviteCode } = await details("id-org");
  for (const user of everyone.slice(1)) {
    await call(user, "joinGroup", { inviteCode, displayName: NAMES[user] });
  }
  await call("id-org", "runDraw", { groupId });

  const gifteeOf = async (user: string) => (await details(user)).myGiftee!.id;
  const pairs = async (users = everyone) =>
    new Map(await Promise.all(users.map(async (u) => [u, await gifteeOf(u)] as const)));
  const chats = async (user: string) => (await call(user, "myChats", { groupId })) as MyChats;
  const write = async (santa: string, text: string) =>
    (await call(santa, "sendMessage", { groupId, gifteeId: await gifteeOf(santa), text })) as MyChats;
  const reply = async (giftee: string, text: string) =>
    (await call(giftee, "sendMessage", {
      groupId, chatId: (await chats(giftee)).withSanta!.chatId, text,
    })) as MyChats;
  const saved = async () =>
    (await local.db.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: "pk = :pk",
      ExpressionAttributeValues: { ":pk": `CHAT#${groupId}` },
    }))).Items!;
  return { groupId, details, pairs, chats, write, reply, saved };
}

test("a Santa and their giftee can write to each other", async () => {
  const { pairs, chats, write, reply } = await drawnGroup();
  const giftee = (await pairs()).get("id-1")!;
  assert.equal((await chats(giftee)).withSanta, null);

  await write("id-1", "  What's your size?  ");
  await reply(giftee, "Medium!");
  assert.deepEqual((await chats("id-1")).withGiftee, [
    { fromMe: true, text: "What's your size?" },
    { fromMe: false, text: "Medium!" },
  ]);
  assert.deepEqual((await chats(giftee)).withSanta!.messages, [
    { fromMe: false, text: "What's your size?" },
    { fromMe: true, text: "Medium!" },
  ]);
});

test("a giftee's response never contains their Santa's id or name", async () => {
  const { pairs, chats, write, reply } = await drawnGroup();
  for (const [santa, giftee] of await pairs()) {
    await write(santa, "hello");
    const responses = [await chats(giftee), await reply(giftee, "hi"), await chats(giftee)];
    for (const response of responses) {
      // Exactly these fields and nothing else, so a new one can't slip through.
      assert.deepEqual(Object.keys(response).sort(), ["withGiftee", "withSanta"]);
      assert.deepEqual(Object.keys(response.withSanta!).sort(), ["chatId", "messages"]);
      for (const message of [...response.withSanta!.messages, ...response.withGiftee]) {
        assert.deepEqual(Object.keys(message).sort(), ["fromMe", "text"]);
      }
      const raw = JSON.stringify(response);
      assert.ok(!raw.includes(santa) && !raw.includes(NAMES[santa]!));
      // Stronger: it names nobody at all.
      for (const [id, name] of Object.entries(NAMES)) {
        assert.ok(!raw.includes(id) && !raw.includes(name));
      }
      assert.match(response.withSanta!.chatId, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    }
  }
});

test("the organiser and other members can't read or join a chat", async () => {
  const { groupId, details, pairs, chats, write, reply } = await drawnGroup();
  const draw = await pairs();
  const [santa, giftee] = [...draw].find(([a, b]) => a !== "id-org" && b !== "id-org")!;
  const others = everyone.filter((user) => user !== santa && user !== giftee);
  assert.ok(others.includes("id-org"));
  const chatsBefore = await Promise.all(others.map(chats));
  const detailsBefore = await Promise.all(everyone.map(details));

  await write(santa, "TOP-SECRET question");
  await reply(giftee, "TOP-SECRET answer");
  const { chatId } = (await chats(giftee)).withSanta!;

  assert.deepEqual(await Promise.all(others.map(chats)), chatsBefore);
  assert.deepEqual(await Promise.all(everyone.map(details)), detailsBefore, "no trace on the group page");
  for (const user of others) {
    // Even knowing the chat's id or the giftee's id doesn't let anyone else in.
    await assert.rejects(call(user, "sendMessage", { groupId, chatId, text: "x" }), /chat has ended/);
    await assert.rejects(call(user, "sendMessage", { groupId, gifteeId: giftee, text: "x" }), /chat has ended/);
  }
  await assert.rejects(call("stranger", "myChats", { groupId }), /Group not found/);
  await assert.rejects(call("stranger", "sendMessage", { groupId, chatId, text: "x" }), /Group not found/);
  assert.equal((await chats(santa)).withGiftee.length, 2);
});

test("after a dropout, chats between old matches are gone and the rest are kept", async () => {
  const { groupId, pairs, chats, write, reply, saved } = await drawnGroup();
  const oldPairs = await pairs();
  const oldChatIds = new Map<string, string>(); // giftee -> chat id
  for (const [santa, giftee] of oldPairs) {
    await write(santa, `old question for ${giftee}`);
    await reply(giftee, "old answer");
    oldChatIds.set(giftee, (await chats(giftee)).withSanta!.chatId);
  }

  await call("id-org", "removeMember", { groupId, memberId: "id-4" });
  const newPairs = await pairs(everyone.filter((user) => user !== "id-4"));
  let kept = 0;
  for (const [santa, giftee] of newPairs) {
    if (oldPairs.get(santa) === giftee) {
      kept++;
      assert.equal((await chats(santa)).withGiftee.length, 2);
      assert.equal((await chats(giftee)).withSanta!.messages.length, 2);
      continue;
    }
    assert.deepEqual((await chats(santa)).withGiftee, []);
    assert.equal((await chats(giftee)).withSanta, null);
    // Pages left open from before can't reach the new person by mistake.
    const stale = [
      [santa, { gifteeId: oldPairs.get(santa) }],
      [giftee, { chatId: oldChatIds.get(giftee) }],
    ] as const;
    for (const [user, target] of stale) {
      await assert.rejects(call(user, "sendMessage", { groupId, ...target, text: "x" }), /chat has ended/);
    }
  }
  assert.ok(kept < newPairs.size);
  assert.equal((await saved()).length, kept, "old chats are deleted, not just hidden");

  // Even once the new Santa has written, a reply from an old page must not reach them.
  for (const [santa, giftee] of newPairs) {
    if (oldPairs.get(santa) === giftee) continue;
    await write(santa, "hello from someone new");
    const oldReply = { groupId, chatId: oldChatIds.get(giftee), text: "meant for my old Santa" };
    await assert.rejects(call(giftee, "sendMessage", oldReply), /chat has ended/);
    assert.deepEqual((await chats(santa)).withGiftee, [
      { fromMe: true, text: "hello from someone new" },
    ]);
  }
  await assert.rejects(chats("id-4"), /Group not found/);
});

test("a message sent during a re-match is refused and not saved", async () => {
  const { groupId, pairs, saved } = await drawnGroup();
  const draw = await pairs();
  const santa = [...draw].find(([user, giftee]) => user !== "id-org" && giftee !== "id-org")![0];
  const giftee = draw.get(santa)!;
  // The giftee is removed after the message's checks pass, just before it saves.
  const db = {
    send: async (command: object) => {
      if (command instanceof TransactWriteCommand) {
        await call("id-org", "removeMember", { groupId, memberId: giftee });
      }
      return local.db.send(command as QueryCommand);
    },
  } as unknown as Context["db"];
  await assert.rejects(
    call(santa, "sendMessage", { groupId, gifteeId: giftee, text: "hi" }, db),
    /just changed/,
  );
  assert.equal((await saved()).length, 0);
});

test("messages are checked, and the giftee can't write first", async () => {
  const { groupId, pairs, chats, write } = await drawnGroup();
  await assert.rejects(write("id-1", "   "), /Message is required/);
  await assert.rejects(write("id-1", "x".repeat(301)), /300 characters/);
  await write("id-1", "x".repeat(300));
  const notMine = everyone.find((user) => user !== "id-2")!;
  const unmatched = (await pairs()).get("id-2") === notMine ? "id-1" : notMine;
  await assert.rejects(
    call("id-2", "sendMessage", { groupId, gifteeId: unmatched, text: "x" }), /chat has ended/,
  );
  const quiet = [...(await pairs())].find(([santa]) => santa !== "id-1")![1];
  assert.equal((await chats(quiet)).withSanta, null);
  await assert.rejects(call(quiet, "sendMessage", { groupId, chatId: "guess", text: "x" }), /chat has ended/);
  await assert.rejects(call(quiet, "sendMessage", { groupId, text: "x" }), /chat has ended/);

  const open = (await call("id-org", "createGroup", { name: "New", budget: 5, displayName: "O" })) as Group;
  await assert.rejects(call("id-org", "myChats", { groupId: open.id }), /once names are drawn/);
});

test("a chat stops at 100 messages", async () => {
  const { write, chats } = await drawnGroup();
  for (let i = 0; i < 100; i++) await write("id-1", `message ${i}`);
  await assert.rejects(write("id-1", "one more"), /chat is full/);
  assert.equal((await chats("id-1")).withGiftee.length, 100);
});
