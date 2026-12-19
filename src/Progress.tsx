import type { GroupDetails } from "./api";

const MAX_BULBS = 12;
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * "4 of 6 joined, 3 wishlists added", with a string of lights that fills up to match.
 * After the draw, the organiser's lights show gifts ready instead.
 */
export function Progress({ group }: { group: GroupDetails }) {
  const joined = group.members.length;
  const open = group.status === "OPEN";
  const total = open ? Math.max(group.expectedMembers ?? 0, joined) : joined;
  const people = !open
    ? `${joined} people`
    : total > joined
      ? `${joined} of ${total} joined`
      : `${joined} joined`;

  // One bulb per person, or twelve bulbs standing in for a larger group.
  const bulbs = Math.min(total, MAX_BULBS);
  const scale = (n: number) => Math.round((n / total) * bulbs);
  const lit = scale(group.giftsReady ?? group.wishlistCount);
  const on = scale(joined);

  return (
    <div className="progress">
      <div className="lights" aria-hidden="true">
        {Array.from({ length: bulbs }, (_, i) => (
          <i key={i} className={i < lit ? "bulb lit" : i < on ? "bulb on" : "bulb"} />
        ))}
      </div>
      <p>{people}, {count(group.wishlistCount, "wishlist")} added</p>
      {group.giftsReady !== null && (
        <p>{group.giftsReady === joined ? `All ${joined} gifts ready` : `${group.giftsReady} of ${joined} gifts ready`}</p>
      )}
    </div>
  );
}
