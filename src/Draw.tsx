import { useState } from "react";
import { runDraw, type GroupDetails } from "./api";
import { useAction } from "./useAction";

const MIN_MEMBERS = 4; // the server checks this too

/** The organiser's button for starting the draw. */
export function DrawNames({
  group,
  onDrawn,
}: {
  group: GroupDetails;
  onDrawn: (group: GroupDetails) => void;
}) {
  const { busy, error, run } = useAction();
  const missing = MIN_MEMBERS - group.members.length;

  function draw() {
    const question = `Draw names for ${group.members.length} people? Nobody can join or change off-limits afterwards.`;
    if (window.confirm(question)) void run(async () => onDrawn(await runDraw(group.id)));
  }

  return (
    <section className="card">
      <h2>Draw names</h2>
      <p>
        {missing > 0
          ? `You need at least ${MIN_MEMBERS} people. ${missing} more to go.`
          : "Start once everyone has joined and set their off-limits. You'll only see your own match."}
      </p>
      {error && <p role="alert" className="error">{error}</p>}
      <button type="button" disabled={busy || missing > 0} onClick={draw}>
        {busy ? "Drawing…" : "Draw names"}
      </button>
    </section>
  );
}

/** Hidden until tapped, so opening the page next to a friend doesn't give it away. */
export function Reveal({ giftee }: { giftee: NonNullable<GroupDetails["myGiftee"]> }) {
  const [shown, setShown] = useState(false);
  return (
    <section className="card reveal">
      <h2>Names have been drawn</h2>
      {giftee.changed && <p className="notice">Someone left the group, so you have a new person.</p>}
      {shown ? (
        <>
          <p>You're the Secret Santa for</p>
          <p className="giftee">{giftee.name}</p>
          {giftee.wishlist.length > 0 ? (
            <>
              <p>Their wishlist:</p>
              <ul>{giftee.wishlist.map((wish, i) => <li key={i}>{wish}</li>)}</ul>
            </>
          ) : (
            <p>Their wishlist is empty for now. Check back later.</p>
          )}
        </>
      ) : (
        <p>Make sure nobody is looking at your screen.</p>
      )}
      <button type="button" onClick={() => setShown(!shown)}>
        {shown ? "Hide" : "Show who I got"}
      </button>
    </section>
  );
}
