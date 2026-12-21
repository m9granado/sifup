import { rosterWaitlistRows, sortByWhatsappOrder } from "./store";
import { squadTargetFor } from "./sifup-constants";
import type { Match, MatchPlayer, Team } from "./types";
import type { TeamRule } from "./private-balance";

export function callUp(match: Match, rows: MatchPlayer[]) {
  const target = squadTargetFor(match);
  const confirmed = sortByWhatsappOrder(rows.filter(row => row.attendanceStatus === "confirmed"))
    .sort((a, b) => Number(!!b.rosterPriority) - Number(!!a.rosterPriority));
  const waiting = rosterWaitlistRows(rows);
  const free = Math.max(0, target - confirmed.length);
  const date = new Intl.DateTimeFormat("es-CL", { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${match.date}T12:00:00`));
  const format = match.matchFormat === "rey_de_la_cancha" ? "Rey de la cancha" : `${target / 2} contra ${target / 2}`;
  const numbered = (row: MatchPlayer, index: number) => `${index + 1}. ${row.name}`;
  const message = [
    `⚽ *SIFUP · ${date}*`, [match.time, match.location, format].filter(Boolean).join(" · "), "",
    `*Confirmados (${confirmed.length}/${target})*`, ...confirmed.map(numbered),
    ...Array.from({ length: free }, (_, i) => `${confirmed.length + i + 1}. Cupo libre`),
    "", `*Lista de espera (${waiting.length})*`, ...waiting.map(numbered),
  ].join("\n");
  return { confirmed, waiting, free, target, message };
}

export const layers = ["Arquero", "Defensa", "Mediocampista", "Delantero"] as const;
export type Layer = typeof layers[number];
export type Entry = { row: MatchPlayer; role: Layer; points: number; playerId?: string; usual: string };

export function balancedSides(entries: Entry[], rules: TeamRule[]) {
  if (entries.length !== 14) return null;
  const apart = rules.filter(rule => rule.kind === "apart").map(rule => [rule.a, rule.b].map(id => entries.findIndex(e => e.playerId === id))).filter(pair => pair.every(index => index >= 0));
  let best: Team[] | null = null;
  let score = Infinity, spread = Infinity, moves = Infinity;
  const sides: Team[] = [];
  function split(i: number, red: number, gap: number, changed: number) {
    if (red > 7 || i - red > 7) return;
    if (i === entries.length) {
      if (apart.some(([a, b]) => sides[a] === sides[b])) return;
      const penalty = layers.reduce((sum, role, index) => {
        const count = (side: Team) => entries.filter((e, j) => sides[j] === side && e.role === role).length;
        const ideal = index ? 2 : 1;
        return sum + (index ? 1 : 10) * (Math.abs(count("A") - ideal) + Math.abs(count("B") - ideal));
      }, 0);
      const delta = Math.abs(gap);
      if (penalty < score || (penalty === score && (delta < spread || (delta === spread && changed < moves)))) {
        best = [...sides]; score = penalty; spread = delta; moves = changed;
      }
      return;
    }
    const entry = entries[i];
    for (const side of ["A", "B"] as const) {
      sides[i] = side;
      split(i + 1, red + Number(side === "A"), gap + (side === "A" ? entry.points : -entry.points), changed + Number(entry.row.team !== side));
    }
  }
  split(0, 0, 0, 0);
  return best as Team[] | null;
}
