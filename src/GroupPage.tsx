import { useEffect, useState, type FormEvent } from "react";
import { groupDetails, removeMember, saveOffLimits, saveWishlist, type GroupDetails } from "./api";
import { Countdown } from "./Countdown";
import { DrawNames } from "./Draw";
import { ExchangeDate } from "./ExchangeDate";
import { Progress } from "./Progress";
import { Reveal } from "./Reveal";
import { messageOf, useAction } from "./useAction";
import { homeLink, inviteUrl } from "./useRoute";

export function GroupPage({ id }: { id: string }) {
  const [group, setGroup] = useState<GroupDetails>();
  const [error, setError] = useState("");

  useEffect(() => {
    groupDetails(id).then(setGroup, (e) => setError(messageOf(e)));
  }, [id]);

  return (
    <>
      <p className="back"><a href={homeLink}>← Your groups</a></p>
      {error && <section className="card"><p role="alert" className="error">{error}</p></section>}
      {!group && !error && <section className="card"><p>Loading…</p></section>}
      {group && (
        <>
          <section className="group-head">
            <h1>{group.name}</h1>
            <p>Budget ₹{group.budget.toLocaleString("en-IN")} per gift</p>
            {group.exchangeDate && <Countdown date={group.exchangeDate} />}
            <Progress group={group} />
            {group.inviteCode && group.status === "OPEN" && <InviteLink code={group.inviteCode} />}
          </section>
          {group.myGiftee && (
            // The key wraps the gift up again if a dropout changes the match.
            <Reveal key={group.myGiftee.id} groupId={group.id} giftee={group.myGiftee} onChange={setGroup} />
          )}
          <Members group={group} onChange={setGroup} />
          {group.isOrganiser && <ExchangeDate group={group} onChange={setGroup} />}
          <Wishlist group={group} />
          <OffLimits group={group} />
          {group.isOrganiser && group.status === "OPEN" && (
            <DrawNames group={group} onDrawn={(drawn) => { setGroup(drawn); window.scrollTo(0, 0); }} />
          )}
        </>
      )}
    </>
  );
}

function InviteLink({ code }: { code: string }) {
  const url = inviteUrl(code);
  const { done, error, run } = useAction();
  return (
    <div className="invite">
      <label>
        Invite link
        <input readOnly value={url} onFocus={(event) => event.currentTarget.select()} />
      </label>
      <button type="button" onClick={() => void run(() => navigator.clipboard.writeText(url))}>
        {done ? "Copied" : "Copy link"}
      </button>
      {error && <p role="alert" className="error">Couldn't copy. Select the link and copy it yourself.</p>}
    </div>
  );
}

function Members({
  group,
  onChange,
}: {
  group: GroupDetails;
  onChange: (group: GroupDetails) => void;
}) {
  const { busy, error, run } = useAction();

  function remove(member: GroupDetails["members"][number]) {
    const drawn = group.status !== "OPEN";
    let question = `Remove ${member.name} from the group? This can't be undone.`;
    if (drawn) question += " Anyone whose match changes will be told, but you won't see who.";
    if (drawn && group.members.length === 4) {
      question += " With only 3 people left, everyone will be able to work out who has whom.";
    }
    if (window.confirm(question)) {
      void run(async () => onChange(await removeMember(group.id, member.id)));
    }
  }

  return (
    <section className="card">
      <h2>Members ({group.members.length})</h2>
      <ul className="members">
        {group.members.map((member) => (
          <li key={member.id}>
            {member.name}
            {member.isYou && " (you)"}
            {member.isOrganiser && <span>Organiser</span>}
            {group.isOrganiser && !member.isYou && (
              <button
                type="button"
                className="remove"
                aria-label={`Remove ${member.name}`}
                disabled={busy}
                onClick={() => remove(member)}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  );
}

function Wishlist({ group }: { group: GroupDetails }) {
  const [text, setText] = useState(group.myWishlist.join("\n"));
  const { busy, done, error, run, reset } = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    const items = text.split("\n").map((line) => line.trim()).filter(Boolean);
    void run(async () => setText((await saveWishlist(group.id, items)).join("\n")));
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Your wishlist</h2>
      <p id="wishlist-help">One gift idea per line. Only the person who draws you will see it.</p>
      <textarea
        aria-label="Your wishlist"
        aria-describedby="wishlist-help"
        rows={5}
        value={text}
        disabled={busy}
        onChange={(event) => { setText(event.target.value); reset(); }}
        placeholder={"Filter coffee\nA cosy mystery novel"}
      />
      {error && <p role="alert" className="error">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? "Saving…" : "Save wishlist"}</button>
      <p role="status" className="saved">{done && "Wishlist saved"}</p>
    </form>
  );
}

function OffLimits({ group }: { group: GroupDetails }) {
  const [chosen, setChosen] = useState(new Set(group.myOffLimits));
  const { busy, done, error, run, reset } = useAction();
  const others = group.members.filter((member) => !member.isYou);
  const locked = group.status !== "OPEN";

  function toggle(id: string) {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    setChosen(next);
    reset();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => setChosen(new Set(await saveOffLimits(group.id, [...chosen]))));
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Off-limits</h2>
      <p>
        Tick anyone you shouldn't be matched with, like a roommate or sibling. You won't draw them
        and they won't draw you. Only you can see this list.
      </p>
      {locked && <p>Names have been drawn, so this can't change now.</p>}
      {others.length === 0 ? (
        <p>You can pick people once others have joined.</p>
      ) : (
        <>
          <fieldset disabled={locked || busy}>
            <legend className="visually-hidden">People who are off-limits</legend>
            {others.map((member) => (
              <label key={member.id} className="check">
                <input type="checkbox" checked={chosen.has(member.id)} onChange={() => toggle(member.id)} />
                {member.name}
              </label>
            ))}
          </fieldset>
          {error && <p role="alert" className="error">{error}</p>}
          {!locked && <button type="submit" disabled={busy}>{busy ? "Saving…" : "Save off-limits"}</button>}
          <p role="status" className="saved">{done && "Off-limits saved"}</p>
        </>
      )}
    </form>
  );
}
