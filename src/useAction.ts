import { useState } from "react";

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Please try again.";

/** Tracks a save: busy while it runs, then either done or an error message. */
export function useAction() {
  const [status, setStatus] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");

  async function run(action: () => Promise<void>) {
    setStatus("busy");
    setError("");
    try {
      await action();
      setStatus("done");
    } catch (e) {
      setError(messageOf(e));
      setStatus("idle");
    }
  }

  return { busy: status === "busy", done: status === "done", error, run, reset: () => setStatus("idle") };
}
