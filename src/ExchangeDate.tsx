import { useState, type FormEvent } from "react";
import { localToday } from "../lib/dates";
import { setExchangeDate, type GroupDetails } from "./api";
import { useAction } from "./useAction";

/** The organiser's form for choosing when gifts are exchanged. */
export function ExchangeDate({
  group,
  onChange,
}: {
  group: GroupDetails;
  onChange: (group: GroupDetails) => void;
}) {
  const [date, setDate] = useState(group.exchangeDate ?? "");
  const { busy, done, error, run, reset } = useAction();

  const save = (next: string) =>
    run(async () => {
      const updated = await setExchangeDate(group.id, next || null);
      setDate(next);
      onChange(updated);
    });

  function submit(event: FormEvent) {
    event.preventDefault();
    void save(date);
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Gift exchange day</h2>
      <label>
        Everyone will see a countdown to this date
        <input
          type="date"
          required
          min={localToday()}
          value={date}
          disabled={busy}
          onChange={(event) => { setDate(event.target.value); reset(); }}
        />
      </label>
      {error && <p role="alert" className="error">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? "Saving…" : "Save date"}</button>
      {group.exchangeDate && (
        <button type="button" className="quiet" disabled={busy} onClick={() => void save("")}>
          Remove date
        </button>
      )}
      <p role="status" className="saved">{done && (group.exchangeDate ? "Date saved" : "Date removed")}</p>
    </form>
  );
}
