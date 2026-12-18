import { randomInt } from "node:crypto";

// The draw is a perfect matching problem: givers on the left, receivers on the
// right, and an edge giver -> receiver whenever that gift is allowed.

/** Two people who must not draw each other, in either direction. */
export type OffLimitPair = readonly [string, string];

/** giver id -> receiver id */
export type Assignment = Map<string, string>;

/** Returns a random integer in [0, max). Tests pass a seeded one. */
export type RandomInt = (max: number) => number;

/** With 3 people there are only two possible draws, so seeing your own giftee reveals everyone's. */
export const MIN_MEMBERS = 4;

type CanGive = (giver: string, receiver: string) => boolean;

const secureRandomInt: RandomInt = (max) => randomInt(max);

/** The edge test: not yourself, and not an off-limits pair. */
function buildCanGive(offLimits: readonly OffLimitPair[]): CanGive {
  const blocked = new Map<string, Set<string>>();
  const block = (a: string, b: string) => {
    const set = blocked.get(a) ?? new Set<string>();
    set.add(b);
    blocked.set(a, set);
  };
  for (const [a, b] of offLimits) {
    block(a, b);
    block(b, a);
  }
  return (giver, receiver) =>
    giver !== receiver && !blocked.get(giver)?.has(receiver);
}

/** Fisher-Yates: every ordering is equally likely. Returns a new array. */
function shuffle<T>(items: readonly T[], random: RandomInt): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

/**
 * Kuhn's algorithm. Returns a valid assignment, or null if none exists.
 * Visiting people in shuffled order varies the result, but NOT uniformly.
 */
function findMatching(
  members: readonly string[],
  canGive: CanGive,
  random: RandomInt,
): Assignment | null {
  const santaOf = new Map<string, string>(); // receiver -> giver

  const tryToPlace = (giver: string, visited: Set<string>): boolean => {
    for (const receiver of shuffle(members, random)) {
      if (!canGive(giver, receiver) || visited.has(receiver)) continue;
      visited.add(receiver);
      const currentSanta = santaOf.get(receiver);
      // Take a free receiver, or one whose current Santa can move elsewhere.
      if (currentSanta === undefined || tryToPlace(currentSanta, visited)) {
        santaOf.set(receiver, giver);
        return true;
      }
    }
    return false;
  };

  for (const giver of shuffle(members, random)) {
    if (!tryToPlace(giver, new Set())) return null;
  }
  return new Map([...santaOf].map(([receiver, giver]) => [giver, receiver]));
}

/**
 * Draws names. Returns null if the off-limits pairs make a draw impossible.
 *
 * Uniform over all valid draws, unless maxTries runs out (only plausible when
 * almost every pair is off-limits). It then falls back to Kuhn's matching,
 * which is valid but not uniform.
 */
export function drawNames(
  members: readonly string[],
  offLimits: readonly OffLimitPair[],
  { random = secureRandomInt, maxTries = 10_000 } = {},
): Assignment | null {
  if (new Set(members).size !== members.length) {
    throw new Error("Duplicate member ids");
  }
  if (members.length < MIN_MEMBERS) {
    throw new Error(`A draw needs at least ${MIN_MEMBERS} members`);
  }

  const canGive = buildCanGive(offLimits);

  // Check feasibility first, so the loop below never hunts for a draw that can't exist.
  const fallback = findMatching(members, canGive, random);
  if (fallback === null) return null;

  // Rejection sampling: reshuffle from scratch on any conflict. Patching the
  // conflict instead would make some draws likelier than others.
  for (let attempt = 0; attempt < maxTries; attempt++) {
    const receivers = shuffle(members, random);
    if (members.every((giver, i) => canGive(giver, receivers[i]!))) {
      return new Map(members.map((giver, i) => [giver, receivers[i]!]));
    }
  }
  return fallback;
}
