import { WIN_POINTS, DRAW_POINTS, LOSS_POINTS } from "@/lib/sifup-constants";
import { calculateRoyalRecord, pointsForMatchRow } from "@/lib/standings";
import type { FormResult } from "@/lib/teams-image";
import type { Match, MatchPlayer, SifupData } from "@/lib/types";

export const outcomes = {
  win: ["✓", "Ganó", WIN_POINTS], loss: ["×", "Perdió", LOSS_POINTS],
  draw: ["−", "Empató", DRAW_POINTS], none: ["", "No jugó", 0],
} as const;

export function Dot({ value, date }: { value: FormResult; date?: string }) {
  const [symbol, label] = outcomes[value];
  const title = date ? `${date}: ${label}` : label;
  return <span className={`rank-dot ${value}`} role="img" title={title} aria-label={title}>{symbol}</span>;
}

export function matchOutcome(match: Pick<Match, "id" | "matchFormat">, appearance: MatchPlayer | undefined, data: SifupData): FormResult {
  if (appearance?.attendanceStatus !== "confirmed") return "none";
  const points = match.matchFormat === "rey_de_la_cancha"
    ? calculateRoyalRecord([appearance], data.matchTeams).points
    : pointsForMatchRow(appearance, data.results.find((item) => item.matchId === match.id));
  return points === WIN_POINTS ? "win" : points === DRAW_POINTS ? "draw" : points === LOSS_POINTS ? "loss" : "none";
}
