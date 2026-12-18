import assert from "node:assert/strict";
import type { Assignment, OffLimitPair, RandomInt } from "./draw.ts";

/** Seeded generator (mulberry32), so a failing test fails the same way every run. */
export function seededRandom(seed: number): RandomInt {
  let state = seed;
  return (max) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * max);
  };
}

export const people = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

/** Makes each possible pair off-limits with the given percentage chance. */
export function randomPairs(members: string[], percent: number, random: RandomInt) {
  const pairs: OffLimitPair[] = [];
  members.forEach((a, i) => {
    for (const b of members.slice(i + 1)) if (random(100) < percent) pairs.push([a, b]);
  });
  return pairs;
}

const isBlocked = (a: string, b: string, offLimits: readonly OffLimitPair[]) =>
  a === b || offLimits.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

/** Lists every valid draw by brute force: the independent answer key. */
export function allValidDraws(members: string[], offLimits: readonly OffLimitPair[]) {
  const draws: Assignment[] = [];
  const extend = (chosen: string[]) => {
    const giver = members[chosen.length];
    if (giver === undefined) {
      draws.push(new Map(members.map((m, i) => [m, chosen[i]!])));
      return;
    }
    for (const receiver of members) {
      if (!chosen.includes(receiver) && !isBlocked(giver, receiver, offLimits)) {
        extend([...chosen, receiver]);
      }
    }
  };
  extend([]);
  return draws;
}

export function assertValid(
  assignment: Assignment,
  members: string[],
  offLimits: readonly OffLimitPair[],
) {
  assert.deepEqual([...assignment.keys()].sort(), [...members].sort(), "everyone gives once");
  assert.deepEqual([...assignment.values()].sort(), [...members].sort(), "everyone receives once");
  for (const [giver, receiver] of assignment) {
    assert.ok(!isBlocked(giver, receiver, offLimits), `${giver} -> ${receiver} is not allowed`);
  }
}
