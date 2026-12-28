import type { Match } from "./types";

const santiagoParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** Interpret the stored wall clock in Santiago, independently of server TZ.
 * A skipped DST time is invalid; a repeated time uses its first occurrence. */
export function santiagoMatchTime(match: { date: string; time: string }): number {
  const time = match.time || "00:00";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(match.date) || !/^\d{2}:\d{2}$/.test(time)) return NaN;
  const wall = `${match.date}T${time}`;
  const base = Date.parse(`${wall}:00Z`);
  if (!Number.isFinite(base)) return NaN;
  // Santiago's contemporary standard and daylight offsets; verify against Intl,
  // so nonexistent local times are never silently shifted into another hour.
  for (const hours of [3, 4]) {
    const candidate = base + hours * 3_600_000;
    const parts = Object.fromEntries(santiagoParts.formatToParts(candidate).map(({ type, value }) => [type, value]));
    if (`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}` === wall) return candidate;
  }
  return NaN;
}

export function upcomingDashboardMatch(matches: Match[], now: Date): Match | undefined {
  let next: Match | undefined;
  let earliest = Infinity;
  for (const match of matches) {
    if (match.status === "suspended" || match.status === "played") continue;
    const time = santiagoMatchTime(match);
    if (time >= now.getTime() && time < earliest) {
      next = match;
      earliest = time;
    }
  }
  return next;
}
