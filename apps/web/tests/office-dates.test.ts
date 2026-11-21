import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, addMonths, calendarWeeks, formatDay, limitDay, parseDateInput } from "../src/officeDates.ts";

test("date fields normalize typed and displayed dates to the same ISO day", () => {
  assert.equal(parseDateInput(" 2026-09-01 "), "2026-09-01");
  assert.equal(parseDateInput(formatDay("2026-09-01")), "2026-09-01");
  assert.equal(parseDateInput("1 sept 2026"), "2026-09-01");
  assert.equal(parseDateInput("29 Feb 2028"), "2028-02-29");
  for (const invalid of ["2027-02-29", "31 Apr 2027", "11/12/2026", "2026-13-01", "2026-04-00", "0000-01-01"]) {
    assert.equal(parseDateInput(invalid), undefined, invalid);
  }
});

test("the calendar starts on Monday and preserves month ends when navigating", () => {
  const weeks = calendarWeeks("2026-11-21");
  assert.equal(weeks.length, 6);
  assert.deepEqual(weeks[0], [
    "2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01",
  ]);
  assert.equal(addMonths("2028-01-31", 1), "2028-02-29");
  assert.equal(addMonths("2028-02-29", -12), "2027-02-28");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

test("calendar navigation cannot move outside the allowed inclusive range", () => {
  const min = "2026-11-03";
  const max = "2026-11-19";
  assert.equal(limitDay(addMonths(min, -1), min, max), min);
  assert.equal(limitDay(addDays(max, 1), min, max), max);
  assert.equal(limitDay(max, min, max), max);
  assert.equal(limitDay(addDays("9999-12-31", 1), min, "9999-12-31"), "9999-12-31");
});
