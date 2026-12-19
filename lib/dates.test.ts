import assert from "node:assert/strict";
import { test } from "node:test";
import { daysBetween, localToday } from "./dates.ts";

test("counts calendar days, across months, years and leap days", () => {
  assert.equal(daysBetween("2026-12-20", "2026-12-20"), 0);
  assert.equal(daysBetween("2026-12-20", "2026-12-24"), 4);
  assert.equal(daysBetween("2026-12-24", "2026-12-20"), -4);
  assert.equal(daysBetween("2026-12-31", "2027-01-01"), 1);
  assert.equal(daysBetween("2028-02-28", "2028-03-01"), 2);
});

test("rejects dates that don't exist", () => {
  for (const bad of ["2026-02-30", "2026-13-01", "24-12-2026", "2026-12-24T00:00", ""]) {
    assert.equal(daysBetween("2026-12-20", bad), null, bad);
  }
});

test("today is the local calendar date, right up to midnight", () => {
  assert.equal(localToday(new Date(2026, 11, 5, 23, 59)), "2026-12-05");
  assert.equal(localToday(new Date(2026, 11, 6, 0, 0)), "2026-12-06");
});
