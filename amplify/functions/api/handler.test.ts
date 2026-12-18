import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { ScanCommand } from "@aws-sdk/lib-dynamodb";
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
