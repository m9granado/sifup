import type { Position } from "./types";

export type FieldRole = Exclude<Position, "Todas">;
export type TeamRule = { kind: "impact" | "apart" | FieldRole; a: string; b: string; value: number };

export function canonicalRule(rule: TeamRule): TeamRule {
  if (rule.a <= rule.b) return rule;
  return { kind: rule.kind, a: rule.b, b: rule.a, value: rule.kind === "apart" ? 1 : -rule.value || 0 };
}

// Recompute from the current verdicts, so editing a comparison never counts it twice.
export function roleRatings(rules: TeamRule[], role: string) {
  const duels = rules.filter(rule => rule.kind === role);
  const ratings = new Map<string, number>();
  for (let round = 0; round < 12 && duels.length; round++) {
    const changes = new Map<string, number>();
    const counts = new Map<string, number>();
    for (const { a, b, value } of duels) {
      const expected = 1 / (1 + 10 ** (((ratings.get(b) ?? 0) - (ratings.get(a) ?? 0)) / 400));
      const delta = 80 * (0.5 + value / 4 - expected);
      changes.set(a, (changes.get(a) ?? 0) + delta);
      changes.set(b, (changes.get(b) ?? 0) - delta);
      counts.set(a, (counts.get(a) ?? 0) + 1);
      counts.set(b, (counts.get(b) ?? 0) + 1);
    }
    for (const [id, delta] of changes) ratings.set(id, (ratings.get(id) ?? 0) + delta / counts.get(id)!);
  }
  return ratings;
}

export function privateAdjustment(rules: TeamRule[], ratings: Map<string, number>, id: string) {
  const impact = rules.find(rule => rule.kind === "impact" && rule.a === id)?.value ?? 0;
  const comparison = Math.max(-1, Math.min(1, (ratings.get(id) ?? 0) / 200));
  return impact + Math.round(comparison * 10) / 10;
}

type Entry = { player?: { id: string }; position: Position; handicap: number; teamIndex: number };

export function balancePrivately<T extends Entry>(ranked: T[], size: 2 | 3, rules: TeamRule[]): T[] {
  const ids = new Set(ranked.map(item => item.player?.id));
  const apart = rules.filter(rule => rule.kind === "apart" && ids.has(rule.a) && ids.has(rule.b));
  const ratings = new Map([...new Set(ranked.map(item => item.position))].map(role => [role, roleRatings(rules, role)]));
  const entries = ranked.map((item, index) => {
    const id = item.player?.id ?? "";
    const extra = privateAdjustment(rules, ratings.get(item.position)!, id);
    const avoid = new Set(apart.flatMap(rule => rule.a === id ? [rule.b] : rule.b === id ? [rule.a] : []));
    return { index, id, role: item.position, extra, strength: Math.round((item.handicap + extra) * 10), avoid };
  });
  if (!apart.length && !entries.some(item => item.extra)) return ranked;

  const roles = [...ratings.keys()];
  entries.sort((a, b) => roles.indexOf(a.role) - roles.indexOf(b.role) || b.strength - a.strength);
  const sides = Array.from({ length: size }, (_, i) => ({ i, members: [] as typeof entries, total: 0 }));
  const max = Math.ceil(entries.length / size);
  const min = Math.floor(entries.length / size);
  const choice: number[] = [];

  // Prefer equal numbers in each line. Relax field lines before giving up on a legal split.
  function place(at: number, strict: boolean, budget: { left: number }): boolean {
    if (--budget.left < 0) return false;
    if (at === entries.length) return sides.every(side => side.members.length >= min);
    const item = entries[at];
    const options = sides.map(side => ({
      side, count: side.members.filter(other => other.role === item.role).length,
    })).sort((a, b) => a.count - b.count || a.side.total - b.side.total || a.side.members.length - b.side.members.length);
    for (const { side, count } of options) {
      if ((strict || item.role === "Arquero") && count > options[0].count) continue;
      if (side.members.length >= max || side.members.some(other => item.avoid.has(other.id))) continue;
      if (side.members.length === 0 && sides.some(other => other.i < side.i && !other.members.length)) continue;
      choice[item.index] = side.i;
      side.members.push(item);
      side.total += item.strength;
      if (place(at + 1, strict, budget)) return true;
      side.total -= item.strength;
      side.members.pop();
    }
    return false;
  }

  if (!place(0, true, { left: 25000 }) && !place(0, false, { left: 50000 })) {
    throw new Error("No se encontró un reparto válido. Revisa las separaciones, los arqueros y los cupos.");
  }
  return ranked.map((item, index) => ({ ...item, teamIndex: choice[index] }));
}
