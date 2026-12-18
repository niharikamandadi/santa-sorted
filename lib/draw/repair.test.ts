import assert from "node:assert/strict";
import { test } from "node:test";
import { drawNames, repairAfterDropout, type Assignment } from "./draw.ts";
import { allValidDraws, assertValid, people, randomPairs, seededRandom } from "./testHelpers.ts";

/** Givers whose giftee differs between two draws, ignoring anyone who left. */
const changed = (before: Assignment, after: Assignment) =>
  [...after.keys()].filter((giver) => before.get(giver) !== after.get(giver)).sort();

test("every repair is valid and changes the fewest possible people", () => {
  const random = seededRandom(11);
  const seen = new Map<number, number>(); // people changed -> how often (0 = impossible)
  for (let round = 0; round < 500; round++) {
    const members = people(4 + random(3));
    const offLimits = randomPairs(members, random(70), random);
    const before = drawNames(members, offLimits, { random });
    if (!before) continue;
    const snapshot = [...before];

    for (const leaver of members) {
      const remaining = members.filter((m) => m !== leaver);
      const options = allValidDraws(remaining, offLimits);
      const repair = repairAfterDropout(before, leaver, offLimits, { random });
      assert.deepEqual([...before], snapshot, "the input must not be modified");

      if (options.length === 0) {
        assert.equal(repair, null);
        seen.set(0, (seen.get(0) ?? 0) + 1);
        continue;
      }
      assert.ok(repair);
      assertValid(repair.assignment, remaining, offLimits);
      assert.deepEqual([...repair.changedGivers].sort(), changed(before, repair.assignment));
      const fewest = Math.min(...options.map((option) => changed(before, option).length));
      assert.equal(repair.changedGivers.length, fewest);
      seen.set(fewest, (seen.get(fewest) ?? 0) + 1);
    }
  }
  for (const size of [0, 1, 2, 3]) assert.ok(seen.get(size), `no case with ${size} changes`);
});

const draw = (pairs: Record<string, string>): Assignment => new Map(Object.entries(pairs));

test("usual case: the leaver's Santa takes over the leaver's giftee", () => {
  const before = draw({ s: "x", x: "g", g: "a", a: "s" });
  const repair = repairAfterDropout(before, "x", [])!;
  assert.deepEqual(repair.changedGivers, ["s"]);
  assert.equal(repair.assignment.get("s"), "g");
});

test("mutual pair: a random third person swaps in", () => {
  const before = draw({ s: "x", x: "s", a: "b", b: "c", c: "a" });
  const random = seededRandom(2);
  const helpers = new Set<string>();
  for (let i = 0; i < 100; i++) {
    const repair = repairAfterDropout(before, "x", [], { random })!;
    assert.equal(repair.changedGivers.length, 2);
    helpers.add(repair.changedGivers.find((giver) => giver !== "s")!);
  }
  assert.deepEqual([...helpers].sort(), ["a", "b", "c"]);
});

test("rejects a leaver who is not in the draw", () => {
  const before = draw({ a: "b", b: "c", c: "d", d: "a" });
  assert.throws(() => repairAfterDropout(before, "z", []), /not part of this draw/);
});
