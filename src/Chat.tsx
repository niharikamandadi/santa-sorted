import { useState, type FormEvent } from "react";
import type { Message } from "./api";
import { useAction } from "./useAction";

const MAX_LENGTH = 300;

/** One anonymous conversation. There is no live updating, so it has a refresh button. */
export function Chat({
  messages,
  them,
  label,
  onSend,
  onRefresh,
}: {
  messages: Message[];
  /** How to show the other person: a name, or "Your Secret Santa". */
  them: string;
  label: string;
  onSend: (text: string) => Promise<void>;
  onRefresh: () => Promise<void>;
}) {
  const [text, setText] = useState("");
  const { busy, error, run } = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await onSend(text);
      setText("");
    });
  }

  return (
    <div className="chat">
      {messages.length > 0 && (
        <ol>
          {messages.map((message, i) => (
            <li key={i} className={message.fromMe ? "mine" : "theirs"}>
              <b>{message.fromMe ? "You" : them}</b>
              {message.text}
            </li>
          ))}
        </ol>
      )}
      <form onSubmit={submit}>
        <label>
          {label}
          <textarea
            rows={2}
            required
            maxLength={MAX_LENGTH}
            value={text}
            disabled={busy}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        {text.length > MAX_LENGTH - 50 && <p>{MAX_LENGTH - text.length} characters left</p>}
        {error && <p role="alert" className="error">{error}</p>}
        <button type="submit" disabled={busy || !text.trim()}>{busy ? "Just a moment…" : "Send"}</button>
        <button type="button" className="quiet" disabled={busy} onClick={() => void run(onRefresh)}>
          Check for new messages
        </button>
      </form>
    </div>
  );
}
