import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  TIME_REFUSED,
  alreadyTimingLine,
  canDeleteTimeEntry,
  canEditEntry,
  deleteTimeEntryRefusal,
  elapsedMinutes,
  entryEditRefusal,
  entryWorkedMinutes,
  formatDuration,
  formatHours,
  formatTimerClock,
  isDateInWeek,
  normalizeNote,
  parseDuration,
  parseWholeMinutes,
  startTimerDecision,
  timeTotals,
  weekEndDate,
  weekStartDate,
} from "@/lib/time-entries";

test("duration parsing accepts the three plain shapes", () => {
  assert.deepEqual(parseDuration("1h 30m"), { ok: true, minutes: 90 });
  assert.deepEqual(parseDuration("90m"), { ok: true, minutes: 90 });
  assert.deepEqual(parseDuration("1.5h"), { ok: true, minutes: 90 });
  assert.deepEqual(parseDuration("2h"), { ok: true, minutes: 120 });
  assert.deepEqual(parseDuration("45m"), { ok: true, minutes: 45 });
  assert.deepEqual(parseDuration("1.25h"), { ok: true, minutes: 75 });
  assert.deepEqual(parseDuration(" 1H 30M "), { ok: true, minutes: 90 });
});

test("empty and wrong durations are refused with a short plain line", () => {
  for (const value of ["", "   ", "soon", "1.2.3h", "90", "-30m", "0m", "1441m", "25h"]) {
    const parsed = parseDuration(value);
    assert.equal(parsed.ok, false, value);
    assert.equal(typeof parsed.error, "string");
    assert.ok(parsed.error.length > 8);
  }
  assert.equal(parseDuration("").error, TIME_REFUSED.durationEmpty);
  assert.equal(parseDuration("90").error, TIME_REFUSED.durationFormat);
  assert.equal(parseDuration("0m").error, TIME_REFUSED.durationRange);
  assert.equal(parseDuration("1441m").error, TIME_REFUSED.durationRange);
});

test("whole minutes stay inside 1 to 1440", () => {
  assert.deepEqual(parseWholeMinutes(1), { ok: true, minutes: 1 });
  assert.deepEqual(parseWholeMinutes(1440), { ok: true, minutes: 1440 });
  assert.equal(parseWholeMinutes(0).ok, false);
  assert.equal(parseWholeMinutes(1441).ok, false);
  assert.equal(parseWholeMinutes(1.5).ok, false);
});

test("duration and hour labels use the expected shapes", () => {
  assert.equal(formatDuration(90), "1h 30m");
  assert.equal(formatDuration(60), "1h");
  assert.equal(formatDuration(45), "45m");
  assert.equal(formatDuration(1440), "24h");
  assert.equal(formatHours(90), "1.5 h");
  assert.equal(formatHours(0), "0.0 h");
  assert.equal(formatHours(600), "10.0 h");
});

test("a running timer works out minutes from its start and cannot be edited", () => {
  const start = "2026-12-21T10:00:00.000Z";
  assert.equal(elapsedMinutes(start, new Date("2026-12-21T10:05:40.000Z")), 5);
  assert.equal(elapsedMinutes(start, new Date("2026-12-21T10:00:20.000Z")), 1);
  assert.equal(elapsedMinutes(start, new Date("2026-12-23T10:00:00.000Z")), 1440);
  assert.equal(formatTimerClock(start, new Date("2026-12-21T10:05:09.000Z")), "00:05:09");

  const running = { minutes: null, started_at: start };
  assert.equal(canEditEntry(running), false);
  assert.equal(entryEditRefusal(running), TIME_REFUSED.runningEdit);
  assert.equal(entryWorkedMinutes(running, new Date("2026-12-21T10:30:00.000Z")), 30);

  const logged = { minutes: 45, started_at: start };
  assert.equal(canEditEntry(logged), true);
  assert.equal(entryEditRefusal(logged), null);
  assert.equal(entryWorkedMinutes(logged), 45);
});

test("one running timer per person: start, already timing, or ask to replace", () => {
  assert.deepEqual(
    startTimerDecision(null, { taskId: "task-a", taskTitle: "Landing page" }),
    { kind: "start" },
  );
  assert.deepEqual(
    startTimerDecision(
      { taskId: "task-a", taskTitle: "Landing page" },
      { taskId: "task-a", taskTitle: "Landing page" },
    ),
    { kind: "already", message: TIME_REFUSED.alreadyTimingThis },
  );
  assert.deepEqual(
    startTimerDecision(
      { taskId: "task-a", taskTitle: "Landing page" },
      { taskId: "task-b", taskTitle: "Price list" },
    ),
    {
      kind: "confirm",
      message: "You are already timing Landing page. Stop it and start this one?",
      existingTaskTitle: "Landing page",
    },
  );
  assert.equal(
    alreadyTimingLine("Landing page"),
    "You are already timing Landing page. Stop it and start this one?",
  );
  assert.equal(
    alreadyTimingLine(null),
    "You are already timing another task. Stop it and start this one?",
  );
});

test("week is Monday first and totals split total from this week", () => {
  assert.equal(weekStartDate("2026-12-21"), "2026-12-21");
  assert.equal(weekStartDate("2026-12-27"), "2026-12-21");
  assert.equal(weekEndDate("2026-12-21"), "2026-12-27");
  assert.equal(isDateInWeek("2026-12-21", "2026-12-21"), true);
  assert.equal(isDateInWeek("2026-12-27", "2026-12-21"), true);
  assert.equal(isDateInWeek("2026-12-28", "2026-12-21"), false);

  const totals = timeTotals(
    [
      { minutes: 60, spentOn: "2026-12-20" },
      { minutes: 90, spentOn: "2026-12-21" },
      { minutes: 30, spentOn: "2026-12-27" },
      { minutes: 45, spentOn: "2026-12-28" },
    ],
    "2026-12-21",
  );
  assert.deepEqual(totals, { totalMinutes: 225, weekMinutes: 120 });
});

test("this week stops at today when the business date is given", () => {
  assert.equal(isDateInWeek("2026-12-21", "2026-12-21", "2026-12-23"), true);
  assert.equal(isDateInWeek("2026-12-23", "2026-12-21", "2026-12-23"), true);
  assert.equal(isDateInWeek("2026-12-24", "2026-12-21", "2026-12-23"), false);
  assert.equal(isDateInWeek("2026-12-27", "2026-12-21", "2026-12-23"), false);
  assert.equal(isDateInWeek("2026-12-20", "2026-12-21", "2026-12-23"), false);

  const totals = timeTotals(
    [
      { minutes: 60, spentOn: "2026-12-20" },
      { minutes: 90, spentOn: "2026-12-21" },
      { minutes: 30, spentOn: "2026-12-23" },
      { minutes: 45, spentOn: "2026-12-24" },
      { minutes: 30, spentOn: "2026-12-27" },
      { minutes: 45, spentOn: "2026-12-28" },
    ],
    "2026-12-21",
    "2026-12-23",
  );
  assert.deepEqual(totals, { totalMinutes: 300, weekMinutes: 120 });
});

test("only the person or an owner deletes an entry, and only in the same business", () => {
  const entry = { tenantId: "tenant-a", createdBy: "user-1" };
  const staff = { tenantId: "tenant-a", userId: "user-1", isOwner: false };
  const otherStaff = { tenantId: "tenant-a", userId: "user-2", isOwner: false };
  const owner = { tenantId: "tenant-a", userId: "user-2", isOwner: true };
  const foreignOwner = { tenantId: "tenant-b", userId: "user-2", isOwner: true };

  assert.equal(canDeleteTimeEntry(entry, staff), true);
  assert.equal(canDeleteTimeEntry(entry, otherStaff), false);
  assert.equal(canDeleteTimeEntry(entry, owner), true);
  assert.equal(canDeleteTimeEntry(entry, foreignOwner), false);

  assert.equal(deleteTimeEntryRefusal(entry, staff), null);
  assert.equal(deleteTimeEntryRefusal(entry, otherStaff), TIME_REFUSED.ownDelete);
  assert.equal(deleteTimeEntryRefusal(entry, owner), null);
  assert.equal(deleteTimeEntryRefusal(entry, foreignOwner), TIME_REFUSED.entry);
});

test("a note is one trimmed line of 500 characters or less", () => {
  assert.deepEqual(normalizeNote("  Wrote the\nlanding   page  "), {
    ok: true,
    note: "Wrote the landing page",
  });
  assert.deepEqual(normalizeNote("   "), { ok: true, note: null });
  const long = normalizeNote("a".repeat(501));
  assert.equal(long.ok, false);
  assert.equal(long.error, TIME_REFUSED.note);
});
