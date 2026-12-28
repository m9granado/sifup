import test from "node:test";
import assert from "node:assert/strict";
import { santiagoMatchTime, upcomingDashboardMatch } from "./dashboard-match-time";
import { nextMatch } from "./store";
import type { Match } from "./types";

const match = (id: string, date: string, time: string, status: Match["status"] = "confirmed") => ({ id, date, time, status } as Match);

test("Santiago summer and winter times are independent of server timezone", () => {
  assert.equal(santiagoMatchTime(match("summer", "2026-12-10", "21:00")), Date.parse("2026-12-11T00:00:00Z"));
  assert.equal(santiagoMatchTime(match("winter", "2026-06-10", "21:00")), Date.parse("2026-06-11T01:00:00Z"));
});

test("upcoming excludes suspended, played and past games; includes exact start", () => {
  const matches = [match("s", "2026-12-10", "21:00", "suspended"), match("p", "2026-12-10", "21:00", "played"), match("next", "2026-12-10", "21:00"), match("later", "2026-12-11", "21:00", "roster_locked")];
  assert.equal(upcomingDashboardMatch(matches, new Date("2026-12-11T00:00:00Z"))?.id, "next");
  assert.equal(upcomingDashboardMatch(matches, new Date("2026-12-11T00:00:00.001Z"))?.id, "later");
  assert.equal(upcomingDashboardMatch(matches.slice(0, 2), new Date("2026-12-10T00:00:00Z")), undefined);
});

test("el partido por defecto usa la hora de Santiago y conserva el último si ya pasaron todos", () => {
  const matches = [match("later", "2026-12-17", "21:00"), match("today", "2026-12-10", "21:00")];
  assert.equal(nextMatch(matches, new Date("2026-12-10T22:00Z"))?.id, "today");
  assert.equal(nextMatch(matches, new Date("2026-12-19T00:00Z"))?.id, "later");
});

test("DST gap is rejected and repeated time resolves to first occurrence", () => {
  assert.ok(Number.isNaN(santiagoMatchTime(match("gap", "2026-09-06", "00:30"))));
  assert.equal(santiagoMatchTime(match("repeat", "2026-04-04", "23:30")), Date.parse("2026-04-05T02:30:00Z"));
});
