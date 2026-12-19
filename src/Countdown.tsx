import { daysBetween, localToday } from "../lib/dates";

const longDate = (date: string) => {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year!, month! - 1, day).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
};

/** Days until gifts are exchanged, on a bauble. */
export function Countdown({ date }: { date: string }) {
  const days = daysBetween(localToday(), date);
  if (days === null) return null;
  if (days < 0) return <p>Gifts were exchanged on {longDate(date)}.</p>;

  return (
    <div className="countdown">
      <div className="bauble" aria-hidden="true">{days === 0 ? "🎁" : days}</div>
      <p>
        <strong>
          {days === 0 ? "It's gift day!" : (
            <>
              <span className="visually-hidden">{days} </span>
              {days === 1 ? "day to go" : "days to go"}
            </>
          )}
        </strong>
        {longDate(date)}
      </p>
    </div>
  );
}
