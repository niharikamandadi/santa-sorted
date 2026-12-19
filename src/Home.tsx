import { useEffect, useState, type FormEvent } from "react";
import { createGroup, myGroups, type Group } from "./api";
import { messageOf, useAction } from "./useAction";
import { groupLink } from "./useRoute";

export function Home() {
  const [groups, setGroups] = useState<Group[]>();
  const [error, setError] = useState("");

  useEffect(() => {
    myGroups().then(setGroups, (e) => setError(messageOf(e)));
  }, []);

  return (
    <>
      <section>
        <h2>Your groups</h2>
        {error && <p role="alert" className="error">{error}</p>}
        {!groups && !error && <p>Loading…</p>}
        {groups?.length === 0 && <p>No groups yet. Create one below, or open an invite link.</p>}
        {groups && groups.length > 0 && (
          <ul className="tags">
            {groups.map((group) => (
              <li key={group.id}>
                <a href={groupLink(group.id)}>
                  <strong>{group.name}</strong>
                  <span>
                    Budget ₹{group.budget.toLocaleString("en-IN")}
                    {group.isOrganiser && " · You're the organiser"}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
      <CreateGroup />
    </>
  );
}

function CreateGroup() {
  const { busy, error, run } = useAction();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void run(async () => {
      const group = await createGroup({
        name: String(fields.get("name")),
        budget: Number(fields.get("budget")),
        displayName: String(fields.get("displayName")),
        expectedMembers: Number(fields.get("expectedMembers")) || undefined,
      });
      window.location.hash = groupLink(group.id);
    });
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Create a group</h2>
      <label>
        Group name
        <input name="name" required maxLength={60} placeholder="Block B Girls Hostel" />
      </label>
      <label>
        Budget per gift (₹)
        <input name="budget" type="number" required min={1} max={100000} step={1} placeholder="500" />
      </label>
      <label>
        How many people are you expecting? (optional)
        <input name="expectedMembers" type="number" min={4} max={200} step={1} placeholder="12" />
      </label>
      <label>
        Your name, as the group will see it
        <input name="displayName" required maxLength={40} autoComplete="name" />
      </label>
      {error && <p role="alert" className="error">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? "Creating…" : "Create group"}</button>
    </form>
  );
}
