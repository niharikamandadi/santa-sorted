import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { TransactionCanceledException } from "@aws-sdk/client-dynamodb";
import { GetCommand, ScanCommand, TransactWriteCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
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
    [{ expectedMembers: 3 }, /Expected people must be/],
    [{ expectedMembers: 6.5 }, /Expected people must be/],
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

test("group progress counts people and wishlists", async () => {
  const { id } = (await call("org", "createGroup", { ...valid, expectedMembers: 6 })) as Group;
  const inviteCode = (await details("org", id)).inviteCode;
  await call("Asha", "joinGroup", { inviteCode, displayName: "Asha B" });
  await call("Asha", "saveWishlist", { groupId: id, items: ["socks"] });
  const { expectedMembers, wishlistCount, members } = await details("org", id);
  assert.deepEqual([members.length, expectedMembers, wishlistCount], [2, 6, 1]);
  const unspecified = await groupWith();
  assert.equal((await details("org", unspecified.id)).expectedMembers, null);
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

test("a draw gives everyone one private, allowed match", async () => {
  const names = ["Asha", "Bina", "Charu", "Divya"];
  const { id } = await groupWith(...names);
  const everyone = ["org", ...names];
  for (const n of everyone) await call(n, "saveWishlist", { groupId: id, items: [`wish-${n}`] });
  await call("Asha", "saveOffLimits", { groupId: id, memberIds: ["Bina"] });
  assert.equal((await details("Asha", id)).myGiftee, null, "nothing to see before the draw");

  const result = (await call("org", "runDraw", { groupId: id })) as GroupDetails;
  assert.equal(result.status, "DRAWN");
  const matches = new Map<string, string>();
  for (const n of everyone) {
    const view = await details(n, id);
    const giftee = view.myGiftee!.name === "Org" ? "org" : view.myGiftee!.name;
    matches.set(n, giftee);
    assert.deepEqual(view.myGiftee!.wishlist, [`wish-${giftee}`]);
    // The whole response mentions only two wishlists: their own and their giftee's.
    const wishes = new Set(JSON.stringify(view).match(/wish-\w+/g));
    assert.deepEqual(wishes, new Set([`wish-${n}`, `wish-${giftee}`]));
  }
  assert.deepEqual([...matches.values()].sort(), [...everyone].sort());
  for (const [giver, giftee] of matches) assert.notEqual(giver, giftee);
  assert.notEqual(matches.get("Asha"), "Bina");
  assert.notEqual(matches.get("Bina"), "Asha", "off-limits works in both directions");
});

test("a draw is refused when it isn't allowed or possible", async () => {
  const { id, inviteCode } = await groupWith("Asha", "Bina");
  const draw = (user: string) => call(user, "runDraw", { groupId: id });
  await assert.rejects(draw("org"), /at least 4/);
  await call("Charu", "joinGroup", { inviteCode, displayName: "Charu" });
  await assert.rejects(draw("Asha"), /Only the organiser/);
  await assert.rejects(draw("stranger"), /Group not found/);

  await call("Asha", "saveOffLimits", { groupId: id, memberIds: ["org", "Bina", "Charu"] });
  await assert.rejects(draw("org"), (error: Error) => {
    assert.match(error.message, /No draw is possible/);
    assert.doesNotMatch(error.message, /Asha|Bina|Charu/);
    return true;
  });
  assert.equal((await details("org", id)).status, "OPEN", "a failed draw leaves the group open");
});

test("two draws at once: only one counts", async () => {
  const { id } = await groupWith("Asha", "Bina", "Charu");
  const draws = await Promise.allSettled([1, 2].map(() => call("org", "runDraw", { groupId: id })));
  assert.deepEqual(draws.map((d) => d.status).sort(), ["fulfilled", "rejected"]);
  await assert.rejects(call("org", "runDraw", { groupId: id }), /already been drawn/);
});

test("a draw is not saved if someone joins while it is running", async () => {
  const { id, inviteCode } = await groupWith("Asha", "Bina", "Charu");
  // Lets a fifth person in after the draw has read the group, just before it saves.
  const db = {
    send: async (command: object) => {
      if (command instanceof TransactWriteCommand) {
        await call("Late", "joinGroup", { inviteCode, displayName: "Late" });
      }
      return local.db.send(command as ScanCommand);
    },
  } as unknown as Context["db"];
  const event = { fieldName: "runDraw", arguments: { groupId: id }, identity: { sub: "org" } };
  await assert.rejects(handleRequest(event, db, TABLE), /just changed/);

  const group = await details("Late", id);
  assert.deepEqual([group.status, group.members.length], ["OPEN", 5]);
  await call("org", "runDraw", { groupId: id });
  assert.ok((await details("Late", id)).myGiftee);
});

test("a dropout after the draw changes as few matches as possible, privately", async () => {
  const names = ["Asha", "Bina", "Charu", "Divya"];
  const { id } = await groupWith(...names);
  await call("org", "runDraw", { groupId: id });
  const nameOf = (user: string) => (user === "org" ? "Org" : user);
  const matches = async (users: string[]) =>
    new Map(await Promise.all(
      users.map(async (u) => [u, (await details(u, id)).myGiftee!] as const),
    ));

  const before = await matches(["org", ...names]);
  const stayed = ["org", "Asha", "Bina", "Charu"];
  const result = (await call("org", "removeMember", { groupId: id, memberId: "Divya" })) as GroupDetails;
  const after = await matches(stayed);

  assert.deepEqual([...after.values()].map((g) => g.name).sort(), stayed.map(nameOf).sort());
  for (const user of stayed) {
    const giftee = after.get(user)!;
    assert.notEqual(giftee.name, nameOf(user));
    const isDifferent = giftee.name !== before.get(user)!.name;
    assert.equal(giftee.changed, isDifferent, "exactly the people affected are told");
  }
  const changes = [...after.values()].filter((g) => g.changed).length;
  assert.ok(changes === 1 || changes === 2);
  assert.deepEqual(Object.keys(result).sort(), Object.keys(await details("org", id)).sort());
  await assert.rejects(details("Divya", id), /Group not found/);
  const stillListed = (await call("Divya", "myGroups")) as Group[];
  assert.ok(!stillListed.some((group) => group.id === id));

  await call("org", "removeMember", { groupId: id, memberId: "Charu" });
  await assert.rejects(call("org", "removeMember", { groupId: id, memberId: "Bina" }), /At least 3/);
});

test("someone can be removed before the draw", async () => {
  const { id } = await groupWith("Asha", "Bina");
  await call("Asha", "saveOffLimits", { groupId: id, memberIds: ["Bina", "org"] });
  await call("org", "removeMember", { groupId: id, memberId: "Bina" });
  const group = await details("Asha", id);
  assert.equal(group.members.length, 2);
  assert.deepEqual(group.myOffLimits, ["org"]);
});

test("only the organiser can remove people, and not themselves", async () => {
  const { id } = await groupWith("Asha", "Bina");
  const remove = (user: string, memberId: string) =>
    call(user, "removeMember", { groupId: id, memberId });
  await assert.rejects(remove("Asha", "Bina"), /Only the organiser/);
  await assert.rejects(remove("org", "org"), /can't be removed/);
  await assert.rejects(remove("org", "stranger"), /isn't in this group/);
  assert.equal((await details("org", id)).members.length, 3);
});

test("if nobody can be re-matched, the draw stays as it was", async () => {
  const { id } = await groupWith("Asha", "Bina", "Charu");
  // Once Charu goes, Asha has nobody left to give to.
  await call("Asha", "saveOffLimits", { groupId: id, memberIds: ["org", "Bina"] });
  await call("org", "runDraw", { groupId: id });
  const before = await details("Asha", id);
  await assert.rejects(call("org", "removeMember", { groupId: id, memberId: "Charu" }), /off-limits/);
  assert.deepEqual(await details("Asha", id), before);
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
