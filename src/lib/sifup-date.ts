const monthNames = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isValidMonthKey(value: string): boolean {
  return MONTH_KEY_RE.test(value);
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.slice(0, 4) === "0000") return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const santiagoDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit",
});

export function todayInSantiago(date: Date = new Date()): string {
  return santiagoDate.format(date);
}

export function currentMonthKey(date: Date = new Date()): string {
  return todayInSantiago(date).slice(0, 7);
}

export function monthKey(date: string): string {
  return date.slice(0, 7);
}

export function weekLabel(date: string): string {
  if (!date) return "";
  const parsed = new Date(`${date}T12:00:00`);
  const week = Math.ceil(parsed.getDate() / 7);
  return `${week}a sem ${monthNames[parsed.getMonth()] ?? ""}`.trim();
}
