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
