import { useEffect, useState, type FormEvent } from "react";
import { createGroup, myGroups, type Group } from "./api";

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Please try again.";

export function Home({ onSignOut }: { onSignOut: () => void }) {
  const [groups, setGroups] = useState<Group[]>();
  const [error, setError] = useState("");

  useEffect(() => {
    myGroups().then(setGroups, (e) => setError(messageOf(e)));
  }, []);

  return (
    <main>
      <section className="card">
        <h2>Your groups</h2>
        {error && <p role="alert" className="error">{error}</p>}
        {!groups && !error && <p>Loading…</p>}
        {groups?.length === 0 && <p>No groups yet. Create your first one below.</p>}
        {groups && groups.length > 0 && (
          <ul className="groups">
            {groups.map((group) => (
              <li key={group.id}>
                <strong>{group.name}</strong>
                <span>
                  Budget ₹{group.budget.toLocaleString("en-IN")}
                  {group.isOrganiser && " · You're the organiser"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <CreateGroup onCreated={(group) => setGroups((current) => [...(current ?? []), group])} />
      <button type="button" className="link" onClick={onSignOut}>Sign out</button>
    </main>
  );
}

function CreateGroup({ onCreated }: { onCreated: (group: Group) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setSaving(true);
    setError("");
    try {
      const group = await createGroup({
        name: String(fields.get("name")),
        budget: Number(fields.get("budget")),
        displayName: String(fields.get("displayName")),
      });
      onCreated(group);
      form.reset();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setSaving(false);
    }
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
        Your name, as the group will see it
        <input name="displayName" required maxLength={40} autoComplete="name" />
      </label>
      {error && <p role="alert" className="error">{error}</p>}
      <button type="submit" disabled={saving}>{saving ? "Creating…" : "Create group"}</button>
    </form>
  );
}
