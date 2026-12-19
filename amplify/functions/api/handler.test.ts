import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { TransactionCanceledException } from "@aws-sdk/client-dynamodb";
import { GetCommand, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { transact, type Context } from "./common.ts";
import type { Group, GroupDetails } from "./groups.ts";
import { handleRequest } from "./handler.ts";
import { startTestTable, TABLE } from "./testTable.ts";

let local: Awaited<ReturnType<typeof startTestTable>>;
before(async () => {
  local = await startTestTable();
});
after(() => local?.stop());

const call = (userId: string | undefined, fieldName: string, args = {}) =>
  handleRequest({ fieldName, arguments: args, identity: { sub: userId } }, local.db, TABLE);
const valid = { name: "Block B", budget: 500, displayName: "Asha" };
const metaKey = (groupId: string) => ({ pk: `GROUP#${groupId}`, sk: "META" });
const details = async (userId: string, groupId: string) =>
  (await call(userId, "groupDetails", { groupId })) as GroupDetails;

/** Creates a group with an organiser called "org" and the given members. */
async function groupWith(...members: string[]) {
  const { id } = (await call("org", "createGroup", { ...valid, displayName: "Org" })) as Group;
  const inviteCode = (await details("org", id)).inviteCode!;
  for (const name of members) await call(name, "joinGroup", { inviteCode, displayName: name });
  return { id, inviteCode };
}

/** Pretends the draw has happened. */
const markDrawn = (groupId: string) =>
  local.db.send(
    new UpdateCommand({
      TableName: TABLE,
      Key: metaKey(groupId),
      UpdateExpression: "SET #status = :drawn",
      ExpressionAttributeNames: { "#status": "status" },
      ExpressionAttributeValues: { ":drawn": "DRAWN" },
    }),
  );
const itemCount = async () =>
  (await local.db.send(new ScanCommand({ TableName: TABLE }))).Count;

test("a created group appears for its organiser and nobody else", async () => {
  const group = await call("asha", "createGroup", { ...valid, name: "  Block B  " });
  assert.deepEqual(await call("asha", "myGroups"), [group]);
  assert.partialDeepStrictEqual(group, {
    name: "Block B", budget: 500, status: "OPEN", isOrganiser: true,
  });
  assert.deepEqual(await call("ravi", "myGroups"), []);
});

test("identity comes from the token, not the arguments", async () => {
  await call("mallory", "createGroup", { ...valid, userId: "victim", organiserId: "victim" });
  assert.deepEqual(await call("victim", "myGroups"), []);
});

test("invalid input gets a clear message and saves nothing", async () => {
  const count = await itemCount();
  for (const [change, message] of [
    [{ name: "   " }, /Group name is required/],
    [{ displayName: "x".repeat(41) }, /Your name must be 40/],
    [{ budget: 0 }, /Budget must be/],
    [{ budget: 99.5 }, /Budget must be/],
  ] as const) {
    await assert.rejects(call("asha", "createGroup", { ...valid, ...change }), message);
  }
  assert.equal(await itemCount(), count);
});

test("signed-out requests are refused", async () => {
  await assert.rejects(call(undefined, "myGroups"), /sign in/);
});

test("internal errors are not shown to the user", async (t) => {
  t.mock.method(console, "error", () => {});
  await assert.rejects(call("asha", "nonsense"), { message: "Something went wrong. Please try again." });
});

test("an invite shows the group, then lets someone join once", async () => {
  const { id, inviteCode } = await groupWith();
  assert.deepEqual(await call("meera", "viewInvite", { inviteCode }), {
    groupId: id, name: "Block B", budget: 500, isOpen: true, alreadyJoined: false,
  });
  await call("meera", "joinGroup", { inviteCode, displayName: "Meera" });
  await call("meera", "joinGroup", { inviteCode, displayName: "Meera again" });

  const group = await details("meera", id);
  assert.deepEqual(group.members, [
    { id: "meera", name: "Meera", isYou: true, isOrganiser: false },
    { id: "org", name: "Org", isYou: false, isOrganiser: true },
  ]);
  assert.equal(group.isOrganiser, false);
  assert.equal(group.inviteCode, null, "only the organiser gets the invite code");
  assert.partialDeepStrictEqual(await call("meera", "viewInvite", { inviteCode }), { alreadyJoined: true });
});

test("joining is refused for bad links, taken names and drawn groups", async () => {
  const { id, inviteCode } = await groupWith("Tara");
  const join = (displayName: string, code: unknown = inviteCode) =>
    call("new", "joinGroup", { inviteCode: code, displayName });
  await assert.rejects(join("New", "wrong"), /isn't valid/);
  await assert.rejects(join("New", ""), /isn't valid/);
  await assert.rejects(join(" tARA "), /already uses that name/);
  await markDrawn(id);
  await assert.rejects(join("New"), /already been drawn/);
  assert.equal((await details("org", id)).members.length, 2);
});

test("outsiders get the same answer for a real group and a made-up one", async () => {
  const { id } = await groupWith();
  await assert.rejects(details("stranger", id), { message: "Group not found" });
  await assert.rejects(details("stranger", "made-up"), { message: "Group not found" });
});

test("wishlists and off-limits lists are visible only to their owner", async () => {
  const { id } = await groupWith("Asha", "Bina");
  await call("Asha", "saveWishlist", { groupId: id, items: [" secret-mug ", "secret-socks"] });
  await call("Asha", "saveOffLimits", { groupId: id, memberIds: ["Bina", "Bina"] });

  const mine = await details("Asha", id);
  assert.deepEqual(mine.myWishlist, ["secret-mug", "secret-socks"]);
  assert.deepEqual(mine.myOffLimits, ["Bina"]);
  for (const other of ["Bina", "org"]) {
    const theirs = await details(other, id);
    assert.deepEqual([theirs.myWishlist, theirs.myOffLimits], [[], []]);
    assert.doesNotMatch(JSON.stringify(theirs), /secret|wishlist"|offLimits"/);
  }
});

test("wishlists are checked, and only members can save one", async () => {
  const { id } = await groupWith();
  const save = (user: string, items: unknown) => call(user, "saveWishlist", { groupId: id, items });
  await assert.rejects(save("org", ["ok", "  "]), /Each wish is required/);
  await assert.rejects(save("org", ["x".repeat(201)]), /200 characters/);
  await assert.rejects(save("org", Array(21).fill("sock")), /at most 20/);
  await assert.rejects(save("stranger", ["sock"]), /Group not found/);
  assert.deepEqual(await save("org", []), []);
});

test("off-limits only accepts other members of the group", async () => {
  const { id } = await groupWith("Asha");
  for (const memberIds of [["org"], ["stranger"], [42]]) {
    await assert.rejects(call("org", "saveOffLimits", { groupId: id, memberIds }), /other people/);
  }
});

test("after the draw, off-limits is locked but wishlists are not", async () => {
  const { id } = await groupWith("Asha");
  await markDrawn(id);
  await assert.rejects(
    call("Asha", "saveOffLimits", { groupId: id, memberIds: ["org"] }),
    /already been drawn/,
  );
  await call("Asha", "saveWishlist", { groupId: id, items: ["late idea"] });
  assert.deepEqual((await details("Asha", id)).myWishlist, ["late idea"]);
});

test("many people can join at the same moment", async () => {
  const { id, inviteCode } = await groupWith();
  const names = Array.from({ length: 20 }, (_, i) => `crowd${i}`);
  await Promise.all(names.map((n) => call(n, "joinGroup", { inviteCode, displayName: n })));
  assert.equal((await details("org", id)).members.length, 21);
  const meta = await local.db.send(new GetCommand({ TableName: TABLE, Key: metaKey(id) }));
  assert.equal(meta.Item!.version, 21, "every join bumps the version");
});

test("transactions that collide are retried, but failed conditions are not", async () => {
  const run = async (code: string) => {
    let attempts = 0;
    const db = {
      send: async () => {
        if (++attempts < 3) {
          throw new TransactionCanceledException({
            message: "", $metadata: {}, CancellationReasons: [{ Code: "None" }, { Code: code }],
          });
        }
      },
    } as unknown as Context["db"];
    const error = await transact(db, []).then(() => null, (e: Error) => e);
    return { attempts, error };
  };
  assert.deepEqual(await run("TransactionConflict"), { attempts: 3, error: null });
  const failed = await run("ConditionalCheckFailed");
  assert.equal(failed.attempts, 1);
  assert.match(failed.error!.message, /just changed/);
});
