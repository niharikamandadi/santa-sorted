import assert from "node:assert/strict";
import { test } from "node:test";
import { drawNames, type Assignment, type OffLimitPair } from "./draw.ts";
import { allValidDraws, assertValid, people, randomPairs, seededRandom } from "./testHelpers.ts";

const asKey = (draw: Assignment) => [...draw].sort().join("|");

test("finds a valid draw exactly when brute force says one exists", () => {
  const random = seededRandom(1);
  let possible = 0;
  let impossible = 0;
  for (let round = 0; round < 600; round++) {
    const members = people(4 + random(3));
    const offLimits = randomPairs(members, random(80), random);
    // maxTries 0 forces the Kuhn fallback, so both paths get checked.
    for (const options of [{ random }, { random, maxTries: 0 }]) {
      const draw = drawNames(members, offLimits, options);
      if (allValidDraws(members, offLimits).length === 0) {
        assert.equal(draw, null);
        impossible++;
      } else {
        assert.ok(draw);
        assertValid(draw, members, offLimits);
        possible++;
      }
    }
  }
  assert.ok(possible > 100 && impossible > 100, "both cases must be exercised");
});

const uniformityCases: { name: string; size: number; offLimits: OffLimitPair[] }[] = [
  { name: "no off-limits", size: 4, offLimits: [] },
  { name: "two off-limits pairs", size: 5, offLimits: [["p0", "p1"], ["p1", "p2"]] },
];
for (const { name, size, offLimits } of uniformityCases) {
  test(`every valid draw is equally likely (${name})`, () => {
    const members = people(size);
    const counts = new Map(allValidDraws(members, offLimits).map((d) => [asKey(d), 0]));
    const expected = 2_000;
    const random = seededRandom(7);
    for (let i = 0; i < expected * counts.size; i++) {
      const key = asKey(drawNames(members, offLimits, { random })!);
      counts.set(key, counts.get(key)! + 1);
    }
    // Chi-square: averages (number of draws - 1) when uniform; allow 4 standard deviations.
    const chiSquare = [...counts.values()].reduce((s, c) => s + (c - expected) ** 2 / expected, 0);
    const freedom = counts.size - 1;
    assert.ok(chiSquare < freedom + 4 * Math.sqrt(2 * freedom), `chi-square ${chiSquare}, df ${freedom}`);
  });
}

test("off-limits works in both directions", () => {
  const random = seededRandom(3);
  for (let i = 0; i < 500; i++) {
    const draw = drawNames(people(4), [["p0", "p1"]], { random })!;
    assert.notEqual(draw.get("p0"), "p1");
    assert.notEqual(draw.get("p1"), "p0");
  }
});

test("returns null when one person is off-limits to everyone", () => {
  assert.equal(drawNames(people(4), [["p0", "p1"], ["p0", "p2"], ["p0", "p3"]]), null);
});

test("handles a 200-person hostel with the real random generator", () => {
  const members = people(200);
  const offLimits = randomPairs(members, 1, seededRandom(5));
  assertValid(drawNames(members, offLimits)!, members, offLimits);
});

test("rejects groups that are too small or contain duplicates", () => {
  assert.throws(() => drawNames(people(3), []), /at least 4/);
  assert.throws(() => drawNames(["a", "b", "c", "a"], []), /Duplicate/);
});
