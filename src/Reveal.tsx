import { useEffect, useRef, useState, type ReactNode } from "react";
import { setGiftBought, type GroupDetails } from "./api";
import { useAction } from "./useAction";

/** Wrapped until tapped, so opening the page next to a friend doesn't give it away. */
export function Reveal({
  groupId,
  giftee,
  onChange,
  children,
}: {
  groupId: string;
  giftee: NonNullable<GroupDetails["myGiftee"]>;
  onChange: (group: GroupDetails) => void;
  /** Shown inside the opened card, so it stays hidden while the gift is wrapped. */
  children?: ReactNode;
}) {
  const { busy, error, run } = useAction();
  const [opened, setOpened] = useState(false);
  const card = useRef<HTMLDivElement>(null);

  // Screen readers announce the result, because focus moves to it.
  useEffect(() => {
    if (opened) card.current?.focus();
  }, [opened]);

  return (
    <section className={opened ? "reveal opened" : "reveal"}>
      {opened ? (
        <div className="match" ref={card} tabIndex={-1}>
          <p>You're Secret Santa for…</p>
          <h2>{giftee.name}! <span aria-hidden="true">🎁</span></h2>
          <div className="wishes">
            {giftee.wishlist.length > 0 ? (
              <>
                <h3>On the wishlist</h3>
                <ul>{giftee.wishlist.map((wish, i) => <li key={i}>{wish}</li>)}</ul>
              </>
            ) : (
              <p>No wishlist yet. Check back in a day or two.</p>
            )}
          </div>
          <div className="bought" role="status">
            {giftee.bought && <p><strong>Gift bought. Nice work, Santa!</strong></p>}
            <button
              type="button"
              className={giftee.bought ? "quiet" : undefined}
              disabled={busy}
              onClick={() =>
                void run(async () => onChange(await setGiftBought(groupId, giftee.id, !giftee.bought)))
              }
            >
              {busy ? "Saving…" : giftee.bought ? "Undo" : "I've bought the gift"}
            </button>
            {error && <p role="alert" className="error">{error}</p>}
            {!giftee.bought && <p>The organiser only sees how many gifts are ready, not whose.</p>}
          </div>
          {children}
        </div>
      ) : (
        <>
          <h2>Names are drawn</h2>
          {giftee.changed && <p className="notice">Someone left the group, so you have a new person.</p>}
        </>
      )}
      <button type="button" className="gift" onClick={() => setOpened(!opened)}>
        <GiftBox />
        <span>{opened ? "Wrap it back up" : "Tap to open your gift"}</span>
      </button>
      {!opened && <p>Check nobody's peeking first.</p>}
    </section>
  );
}

function GiftBox() {
  return (
    <svg viewBox="0 0 200 190" aria-hidden="true">
      <g className="box">
        <rect x="30" y="86" width="140" height="96" rx="6" fill="#fbf3e2" />
        <path d="M30 86h140v14H30z" fill="#e6d8bb" />
        <path d="M88 86h24v96H88z" fill="#1f4a3a" />
      </g>
      <g className="lid">
        <path
          d="M100 52C84 18 48 12 46 32s30 24 54 20c24 4 56 0 54-20s-38-14-54 20z"
          fill="none" stroke="#1f4a3a" strokeWidth="11" strokeLinejoin="round"
        />
        <rect x="20" y="56" width="160" height="32" rx="6" fill="#fffaf0" />
        <path d="M88 56h24v32H88z" fill="#1f4a3a" />
        <circle cx="100" cy="53" r="9" fill="#143429" />
      </g>
    </svg>
  );
}
