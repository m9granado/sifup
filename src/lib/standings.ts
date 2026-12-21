import { DRAW_POINTS, LOSS_POINTS, STANDINGS_WINDOW, WIN_POINTS } from "./sifup-constants";
import { matchRowBelongsToPlayer, playerForMatchRow, whatsappOrderFor } from "./store";
import type { Match, MatchPlayer, MatchResult, MatchTeam, Player, SifupData, Team } from "./types";

import { positions, type Position } from "./types";
import { balancePrivately, type TeamRule } from "./private-balance";

export const playingRoles = positions.filter(p => p !== "Todas");

export function positionFor(player?: Player) {
  return player?.positionProfile?.position ?? (player?.isGoalkeeper ? "Arquero" : "Todas");
}

export function rolesFor(player?: Player): Position[] {
  const position = positionFor(player);
  return player?.positionProfile?.roles ?? (position === "Todas" ? [] : [position]);
}

export function roleLabel(player?: Player) {
  const roles = rolesFor(player);
  return roles.length === 4 ? "Todas" : roles.join(" / ") || "Sin definir";
}

type Performance = { historical: number; recent: number; games: number };

export function handicapFor(player?: Player, standing?: { performance?: Performance }, position = positionFor(player)) {
  const base = player?.positionProfile?.levels[position] ?? player?.skillLevel ?? 3;
  const form = standing?.performance;
  if (!form) return base;
  return Math.round((60 * base + 25 * form.historical + 15 * form.recent) / 10) / 10;
}

export function lineupRole(player?: Player): Position | "Sin definir" {
  return rolesFor(player).length ? positionFor(player) : "Sin definir";
}

export function comparePositions(a?: Player, b?: Player, standings?: Map<string, PlayerStanding>) {
  return positions.indexOf(positionFor(a)) - positions.indexOf(positionFor(b))
    || Number(!rolesFor(a).length) - Number(!rolesFor(b).length)
    || handicapFor(b, standings?.get(b?.id ?? "")) - handicapFor(a, standings?.get(a?.id ?? ""));
}

export function teamHandicap(rows: MatchPlayer[], players: Player[], standings: Map<string, PlayerStanding>) {
  return rows.reduce((sum, row) => sum + handicapFor(playerForMatchRow(row, players), standingForMatchRow(row, players, standings)), 0);
}

export type PlayerStanding = PlayerRecord & {
  performance?: Performance;
  career?: { since: string; wins: number; draws: number; losses: number };
  id: string;
  name: string;
  nickname: string;
  plan: Player["paymentPlan"];
  shortName: string;
  isGoalkeeper: boolean;
  rank: number;
};

export type TeamAssignableRow = Pick<MatchPlayer, "attendanceStatus" | "name" | "playerId" | "team" | "whatsappOrder"> & { id?: string };

export type RankedTeamRow<T extends TeamAssignableRow> = {
  row: T;
  index: number;
  standing?: Pick<PlayerStanding, "performance" | "rank" | "points" | "played" | "wins" | "draws" | "losses">;
  position: ReturnType<typeof positionFor>;
  displayRole: string;
  handicap: number;
  duel: number;
  suggestedTeam: Team;
};

type ScoredAppearance = Pick<MatchPlayer, "matchId" | "team">;
type MatchOutcome = Pick<MatchResult, "matchId" | "winner">;
type RoyalAppearance = Pick<MatchPlayer, "matchId" | "teamId">;
type RoyalTeam = Pick<MatchTeam, "id" | "finalRank">;

export type PlayerRecord = {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  points: number;
  form: string;
};

export function rankingMatches(matches: (Pick<Match, "id" | "date" | "time" | "weekLabel" | "matchFormat"> & Partial<Pick<Match, "status">>)[], results: Pick<MatchResult, "matchId">[], teams: Pick<MatchTeam, "matchId" | "finalRank">[], limit = STANDINGS_WINDOW) {
  const resultMatchIds = new Set(results.map((result) => result.matchId));
  const teamsByMatch = new Map<string, Pick<MatchTeam, "matchId" | "finalRank">[]>();
  teams.forEach((team) => teamsByMatch.set(team.matchId, [...(teamsByMatch.get(team.matchId) ?? []), team]));

  return matches
    .filter((match) => {
      if (match.status === "suspended") return false;
      if (match.matchFormat !== "rey_de_la_cancha") return resultMatchIds.has(match.id);
      const matchTeams = teamsByMatch.get(match.id) ?? [];
      return matchTeams.length > 0 && matchTeams.every((team) => team.finalRank !== undefined);
    })
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
    .slice(0, limit);
}

export function calculateRankingRecord(appearances: MatchPlayer[], matches: Match[], results: MatchResult[], teams: MatchTeam[]) {
  const rankingMatchIds = new Set(rankingMatches(matches, results, teams).map((match) => match.id));
  const eligible = appearances.filter((row) => rankingMatchIds.has(row.matchId));
  const formatByMatchId = new Map(matches.map((match) => [match.id, match.matchFormat]));
  const classicAppearances = eligible.filter((row) => formatByMatchId.get(row.matchId) !== "rey_de_la_cancha");
  const royalAppearances = eligible.filter((row) => formatByMatchId.get(row.matchId) === "rey_de_la_cancha");
  return combinePlayerRecords(
    calculatePlayerRecord(classicAppearances, results),
    calculateRoyalRecord(royalAppearances, teams),
  );
}

export function pointsForMatchRow(row: ScoredAppearance, result?: MatchOutcome) {
  if (!result || row.team === "none") return 0;
  if (result.winner === "draw") return DRAW_POINTS;
  return result.winner === row.team ? WIN_POINTS : LOSS_POINTS;
}

export function calculatePlayerRecord(appearances: ScoredAppearance[], results: MatchOutcome[]): PlayerRecord {
  const resultsByMatch = new Map(results.map((result) => [result.matchId, result]));
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let points = 0;
  let played = 0;

  appearances.forEach((row) => {
    const result = resultsByMatch.get(row.matchId);
    if (!result || row.team === "none") return;
    played += 1;

    if (result.winner === "draw") draws += 1;
    else if (result.winner === row.team) wins += 1;
    else losses += 1;

    points += pointsForMatchRow(row, result);
  });

  return {
    played,
    wins,
    draws,
    losses,
    winRate: played ? Math.round((wins / played) * 100) : 0,
    points,
    form: played ? `${wins}-${draws}-${losses}` : "0-0-0",
  };
}

/**
 * Puntaje de Rey de la Cancha: el equipo campeon de la noche (finalRank 1) suma
 * WIN_POINTS por jugador, los otros dos equipos (finalRank 2 o 3) suman LOSS_POINTS
 * cada uno -- misma escala que la regla semanal clasica, sin distincion de puntos
 * entre 2do y 3er lugar. Noches sin cerrar (finalRank aun no definido) no suman.
 */
export function calculateRoyalRecord(appearances: RoyalAppearance[], teams: RoyalTeam[]): PlayerRecord {
  const teamsById = new Map(teams.map((team) => [team.id, team]));
  let wins = 0;
  let losses = 0;
  let points = 0;
  let played = 0;

  appearances.forEach((row) => {
    if (!row.teamId) return;
    const team = teamsById.get(row.teamId);
    if (!team || !team.finalRank) return;
    played += 1;

    if (team.finalRank === 1) {
      wins += 1;
      points += WIN_POINTS;
    } else {
      losses += 1;
      points += LOSS_POINTS;
    }
  });

  return {
    played,
    wins,
    draws: 0,
    losses,
    winRate: played ? Math.round((wins / played) * 100) : 0,
    points,
    form: played ? `${wins}-0-${losses}` : "0-0-0",
  };
}

export function combinePlayerRecords(a: PlayerRecord, b: PlayerRecord): PlayerRecord {
  const played = a.played + b.played;
  const wins = a.wins + b.wins;
  const draws = a.draws + b.draws;
  const losses = a.losses + b.losses;
  const points = a.points + b.points;
  const decided = wins + draws + losses;
  return {
    played,
    wins,
    draws,
    losses,
    winRate: played ? Math.round((wins / played) * 100) : 0,
    points,
    form: decided ? `${wins}-${draws}-${losses}` : "0-0-0",
  };
}

export function buildStandings(data: Pick<SifupData, "players" | "matchPlayers" | "matches" | "results" | "matchTeams">): PlayerStanding[] {
  return data.players
    .map((player) => {
      const appearances = data.matchPlayers.filter(
        (row) => matchRowBelongsToPlayer(row, player, data.players) && row.attendanceStatus === "confirmed",
      );
      const record = calculateRankingRecord(appearances, data.matches, data.results, data.matchTeams);
      return {
        id: player.id,
        name: player.name,
        nickname: player.nickname,
        plan: player.paymentPlan,
        shortName: player.shortName || "",
        isGoalkeeper: player.isGoalkeeper,
        ...record,
      };
    })
    .sort((a, b) => b.points - a.points || b.winRate - a.winRate || b.played - a.played)
    .map((row, index) => ({ ...row, rank: index + 1 }));
}

export function standingsLookup(standings: PlayerStanding[]): Map<string, PlayerStanding> {
  return new Map(standings.flatMap((row) => [[row.id, row], [row.name.toLowerCase(), row]] as const));
}

export function buildStandingsMap(data: Pick<SifupData, "players" | "matchPlayers" | "matches" | "results" | "matchTeams">, before?: Pick<Match, "date" | "time">): Map<string, PlayerStanding> {
  const standings = standingsLookup(buildStandings(data));
  const matches = data.matches.filter(m => !before?.date || `${m.date} ${m.time}` < `${before.date} ${before.time}`);
  const completed = rankingMatches(matches, data.results, data.matchTeams, Infinity);
  const order = new Map(completed.map((match, index) => [match.id, index]));
  const results = new Map(data.results.map(result => [result.matchId, result]));
  const ranks = new Map(data.matchTeams.map(team => [team.id, team.finalRank]));
  const scores = new Map<string, number[]>();
  const appearances = data.matchPlayers.filter(row => row.attendanceStatus === "confirmed" && order.has(row.matchId))
    .sort((a, b) => order.get(a.matchId)! - order.get(b.matchId)!);
  for (const row of appearances) {
    const match = completed[order.get(row.matchId)!];
    const player = playerForMatchRow(row, data.players);
    if (!player) continue;
    let points = pointsForMatchRow(row, results.get(row.matchId));
    if (match.matchFormat === "rey_de_la_cancha") {
      const rank = row.teamId && ranks.get(row.teamId);
      if (!rank) continue;
      points = rank === 1 ? WIN_POINTS : LOSS_POINTS;
    }
    if (!points) continue;
    const standing = standings.get(player.id);
    if (standing) {
      const career = standing.career ??= { since: match.date, wins: 0, draws: 0, losses: 0 };
      if (match.date < career.since) career.since = match.date;
      if (points === WIN_POINTS) career.wins++;
      else if (points === DRAW_POINTS) career.draws++;
      else career.losses++;
    }
    const history = scores.get(player.id) ?? [];
    history.push(points === WIN_POINTS ? 5 : points === DRAW_POINTS ? 3 : 1);
    scores.set(player.id, history);
  }
  const average = (values: number[]) => values.reduce((sum, n) => sum + n, 0) / values.length;
  for (const [id, history] of scores) {
    const standing = standings.get(id);
    if (standing) standing.performance = {
      historical: average(history), recent: average(history.slice(0, STANDINGS_WINDOW)), games: history.length,
    };
  }
  return standings;
}

export function standingForMatchRow<S>(row: Pick<MatchPlayer, "playerId" | "name">, players: Player[], standings: Map<string, S>): S | undefined {
  const player = playerForMatchRow(row, players);
  return standings.get(player?.id ?? "") ?? standings.get(row.name.toLowerCase());
}

function teamRowOrder(row: Pick<MatchPlayer, "whatsappOrder"> & Partial<Pick<MatchPlayer, "id">>, index: number) {
  if (row.whatsappOrder || row.id) return whatsappOrderFor(row as MatchPlayer);
  return index + 1;
}

function rankByPosition<T extends TeamAssignableRow, S extends NonNullable<RankedTeamRow<T>["standing"]>>(
  rows: T[],
  players: Player[],
  standings: Map<string, S>,
  size: 2 | 3,
  rules?: TeamRule[],
) {
  const mapped = rows
    .map((row, index) => {
      const standing = standingForMatchRow(row, players, standings);
      const player = playerForMatchRow(row, players);
      return { row, index, standing, player, line: positionFor(player), position: positionFor(player), handicap: handicapFor(player, standing) };
    })
    .filter((item) => item.row.attendanceStatus === "confirmed")
    .sort((a, b) => b.handicap - a.handicap
      || (b.standing?.points ?? 0) - (a.standing?.points ?? 0)
      || (a.standing?.rank ?? Infinity) - (b.standing?.rank ?? Infinity)
      || teamRowOrder(a.row, a.index) - teamRowOrder(b.row, b.index)
      || a.row.name.localeCompare(b.row.name));

  // Complete short groups with a versatile player before crossing two different lines.
  const flexible = mapped.filter(item => item.position === "Todas" || (item.position !== "Arquero" && rolesFor(item.player).length > 1));
  const specialists = mapped.filter(item => !flexible.includes(item));
  const paired: typeof mapped = [];
  const singles: typeof mapped = [];
  for (const position of positions) {
    if (position === "Todas") continue;
    const group = specialists.filter(item => item.position === position);
    while (group.length % size && flexible.length) {
      const last = group[group.length - 1];
      const eligible = flexible.filter(item => rolesFor(item.player).includes(position));
      const candidates = eligible.length ? eligible : flexible.filter(item => !rolesFor(item.player).length);
      if (!candidates.length) break;
      const distance = (item: typeof last) => Math.abs(handicapFor(item.player, item.standing, position) - last.handicap);
      const closest = candidates.reduce((a, b) => distance(a) <= distance(b) ? a : b);
      flexible.splice(flexible.indexOf(closest), 1);
      // Unclassified players remain unclassified, including when facing a keeper.
      if (rolesFor(closest.player).length) {
        closest.position = position;
        closest.handicap = handicapFor(closest.player, closest.standing, position);
        closest.line = position;
      }
      group.push({ ...closest, line: position });
    }
    if (group.length % size) singles.push(...group.splice(-(group.length % size)));
    paired.push(...group);
  }
  // Spread remaining multi-position players across lines in complete groups.
  let added = true;
  while (added) {
    added = false;
    for (const position of playingRoles) {
      if (position === "Arquero" && (specialists.some(item => item.position === position) || paired.some(item => item.position === position))) continue;
      const available = flexible.filter(item => rolesFor(item.player).includes(position))
        .sort((a, b) => handicapFor(b.player, b.standing, position) - handicapFor(a.player, a.standing, position));
      if (available.length < size) continue;
      for (const item of available.slice(0, size)) {
        flexible.splice(flexible.indexOf(item), 1);
        paired.push({ ...item, line: position, position, handicap: handicapFor(item.player, item.standing, position) });
      }
      added = true;
    }
  }
  paired.sort((a, b) => positions.indexOf(a.line) - positions.indexOf(b.line));
  // Assign a short goalkeeper group last for equal team sizes, but display it first.
  const keeperGroup = singles[0]?.position === "Arquero";
  if (keeperGroup && singles.length >= size) paired.unshift(...singles.splice(0, size));
  const shortKeeperGroup = singles[0]?.position === "Arquero" && singles.length < size;

  const totals = size === 2 ? [0, 0] : [0, 0, 0];
  let order: number[] = [];
  const ranked = [...paired, ...singles, ...flexible].map((item, index) => {
    if (index % size === 0) {
      order = totals.map((_, i) => i);
      if (Math.floor(index / size) % 2) order.reverse();
      order.sort((a, b) => totals[a] - totals[b]);
    }
    const teamIndex = order[index % size];
    totals[teamIndex] += Math.round(item.handicap * 10);
    return { ...item, displayRole: rolesFor(item.player).length ? item.position : "Sin definir", teamIndex, duel: Math.floor(index / size) };
  });
  if (shortKeeperGroup) ranked.unshift(...ranked.splice(paired.length));
  return rules?.length ? balancePrivately(ranked, size, rules) : ranked;
}

export function playersForLineup(rows: MatchPlayer[], players: Player[], standings: Map<string, PlayerStanding>, size: 2 | 3) {
  const assigned = new Map(rankByPosition(rows, players, standings, size).map(item => [item.player?.id, item.position]));
  return players.map(player => {
    const position = assigned.get(player.id);
    if (!position || !player.positionProfile || position === positionFor(player)) return player;
    return { ...player, isGoalkeeper: position === "Arquero", positionProfile: { ...player.positionProfile, position } };
  });
}

export function buildRankedTeamRows<T extends TeamAssignableRow>(
  rows: T[],
  players: Player[],
  standings: Map<string, NonNullable<RankedTeamRow<T>["standing"]>>,
  rules?: TeamRule[],
): RankedTeamRow<T>[] {
  return rankByPosition(rows, players, standings, 2, rules).map(({ teamIndex, ...item }) => ({
    ...item, suggestedTeam: teamIndex === 0 ? "A" : "B",
  }));
}

export function applyBalancedTeams<T extends TeamAssignableRow>(
  rows: T[],
  players: Player[],
  standings: Map<string, Pick<PlayerStanding, "rank" | "points" | "played" | "wins" | "draws" | "losses">>,
  playableRowIds?: Set<string>,
  rules?: TeamRule[],
): T[] {
  const assignments = new Map<number, Team>();
  buildRankedTeamRows(rows, players, standings, rules).forEach((item) => {
    assignments.set(item.index, item.suggestedTeam);
  });
  return rows.map((row, index) => ({
    ...row,
    team:
      row.attendanceStatus === "confirmed" ||
      (row.attendanceStatus === "waitlist" && Boolean(row.id && (!playableRowIds || playableRowIds.has(row.id))))
        ? assignments.get(index) ?? "none"
        : "none",
  }));
}


export function computePlayerStats(player: Player, data: SifupData) {
  const appearances = data.matchPlayers.filter((row) => matchRowBelongsToPlayer(row, player, data.players) && row.attendanceStatus === "confirmed");
  const record = calculateRankingRecord(appearances, data.matches, data.results, data.matchTeams);
  const matchDebt = appearances.reduce((sum, row) => sum + Math.max(row.amountDue - row.amountPaid, 0), 0);
  const monthlyDebt = data.monthlyPayments.filter((payment) => payment.playerId === player.id).reduce((sum, payment) => sum + Math.max(payment.expectedAmount - payment.amountPaid, 0), 0);
  return {
    appearances,
    ...record,
    matchDebt,
    monthlyDebt,
    pendingDebt: matchDebt + monthlyDebt,
  };
}

export type RoyalAssignableRow = Pick<MatchPlayer, "attendanceStatus" | "name" | "playerId" | "whatsappOrder" | "team" | "teamId">;

export type RankedRoyalTeamRow<T extends RoyalAssignableRow> = {
  row: T;
  index: number;
  standing?: PlayerStanding;
  position: ReturnType<typeof positionFor>;
  displayRole: string;
  handicap: number;
  suggestedTeamIndex: 0 | 1 | 2;
};

export function buildRankedRoyalTeamRows<T extends RoyalAssignableRow>(
  rows: T[],
  players: Player[],
  standings: Map<string, PlayerStanding>,
  rules?: TeamRule[],
): RankedRoyalTeamRow<T>[] {
  return rankByPosition(rows, players, standings, 3, rules).map(({ teamIndex, ...item }) => ({
    ...item, suggestedTeamIndex: teamIndex as 0 | 1 | 2,
  }));
}

export function applyBalancedRoyalTeams<T extends RoyalAssignableRow>(
  rows: T[],
  players: Player[],
  standings: Map<string, PlayerStanding>,
  teamIds: [string, string, string],
  rules?: TeamRule[],
): T[] {
  const assignments = new Map<number, string>();
  buildRankedRoyalTeamRows(rows, players, standings, rules).forEach((item) => {
    assignments.set(item.index, teamIds[item.suggestedTeamIndex]);
  });
  return rows.map((row, index) => ({
    ...row,
    team: "none",
    teamId: row.attendanceStatus === "confirmed" ? assignments.get(index) : undefined,
  }));
}
