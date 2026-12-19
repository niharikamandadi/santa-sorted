import { useEffect, useState, type FormEvent } from "react";
import { joinGroup, viewInvite, type Invite } from "./api";
import { messageOf, useAction } from "./useAction";
import { groupLink, homeLink } from "./useRoute";

export function JoinPage({ code }: { code: string }) {
  const [invite, setInvite] = useState<Invite>();
  const [loadError, setLoadError] = useState("");
  const { busy, error, run } = useAction();

  useEffect(() => {
    viewInvite(code).then(setInvite, (e) => setLoadError(messageOf(e)));
  }, [code]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const displayName = String(new FormData(event.currentTarget).get("displayName"));
    void run(async () => {
      const group = await joinGroup(code, displayName);
      // replace() keeps the Back button from returning to a used invite.
      window.location.replace(groupLink(group.id));
    });
  }

  if (loadError) {
    return (
      <section className="card">
        <p role="alert" className="error">{loadError}</p>
        <a href={homeLink}>Go to your groups</a>
      </section>
    );
  }
  if (!invite) return <section className="card"><p>Loading…</p></section>;

  const heading = (
    <>
      <h2>{invite.name}</h2>
      <p>Secret Santa with a budget of ₹{invite.budget.toLocaleString("en-IN")} per gift.</p>
    </>
  );
  if (invite.alreadyJoined) {
    return (
      <section className="card">
        {heading}
        <p>You're already in this group. <a href={groupLink(invite.groupId)}>Open it</a></p>
      </section>
    );
  }
  if (!invite.isOpen) {
    return (
      <section className="card">
        {heading}
        <p>Names have already been drawn, so this group is closed to new members.</p>
      </section>
    );
  }
  return (
    <form className="card" onSubmit={submit}>
      {heading}
      <label>
        Your name, as the group will see it
        <input name="displayName" required maxLength={40} autoComplete="name" />
      </label>
      {error && <p role="alert" className="error">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? "Joining…" : "Join group"}</button>
    </form>
  );
}
