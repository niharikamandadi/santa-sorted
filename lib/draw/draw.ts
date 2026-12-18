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

export interface Repair {
  assignment: Assignment;
  /** Givers who now have a different giftee. Tell only these people. */
  changedGivers: string[];
}

/**
 * Removes someone after the draw, changing as few people's giftees as possible.
 * Returns null if no valid draw exists without them. Does not modify `current`.
 *
 * The leaver's Santa (start) now has no giftee, and the leaver's giftee
 * (orphan) has no Santa. We need an augmenting path from start to orphan, and
 * breadth-first search finds a shortest one, which means the fewest changes.
 */
export function repairAfterDropout(
  current: Assignment,
  leaver: string,
  offLimits: readonly OffLimitPair[],
  { random = secureRandomInt } = {},
): Repair | null {
  const santaOf = new Map([...current].map(([giver, receiver]) => [receiver, giver]));
  const start = santaOf.get(leaver);
  const orphan = current.get(leaver);
  if (start === undefined || orphan === undefined) {
    throw new Error("The leaver is not part of this draw");
  }

  const canGive = buildCanGive(offLimits);
  const receivers = [...current.keys()].filter((id) => id !== leaver);

  // "cameFrom.get(y) === u" means: u would take y's giftee, so y needs a new one.
  const cameFrom = new Map<string, string | null>([[start, null]]);
  const queue = [start];

  // The loop also visits givers pushed onto the queue while it is running.
  for (const giver of queue) {
    for (const receiver of shuffle(receivers, random)) {
      if (!canGive(giver, receiver)) continue;
      if (receiver === orphan) {
        return applyPath(current, leaver, giver, orphan, cameFrom);
      }
      const currentSanta = santaOf.get(receiver)!;
      if (!cameFrom.has(currentSanta)) {
        cameFrom.set(currentSanta, giver);
        queue.push(currentSanta);
      }
    }
  }
  return null;
}

/** Walks the path backwards: each giver takes the new giftee and hands their old one back. */
function applyPath(
  current: Assignment,
  leaver: string,
  lastGiver: string,
  orphan: string,
  cameFrom: Map<string, string | null>,
): Repair {
  const assignment = new Map(current);
  assignment.delete(leaver);
  const changedGivers: string[] = [];

  let giver: string | null = lastGiver;
  let newGiftee = orphan;
  while (giver !== null) {
    const oldGiftee = current.get(giver)!;
    assignment.set(giver, newGiftee);
    changedGivers.push(giver);
    newGiftee = oldGiftee;
    giver = cameFrom.get(giver)!;
  }
  return { assignment, changedGivers };
}
