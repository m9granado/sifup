import type { Match, MatchPlayer, MatchResult, MonthlyPayment, Player, SifupData } from "./types";
import { MONTHLY_AMOUNT, PER_MATCH_AMOUNT, squadTargetFor } from "./sifup-constants";
import { currentMonthKey } from "./sifup-date";
import { upcomingDashboardMatch } from "./dashboard-match-time";
import { cleanPlayerName } from "./parser";

export { currentMonthKey };

export function normalizeName(value: string) {
  return cleanPlayerName(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const PITI_ALIASES = ["piti", "pituto", "cristopher"];

export function findPlayerByAlias(players: Player[], name: string): Player | undefined {
  const clean = name.trim().toLowerCase();
  const normalized = clean === "wictor" ? "victor" : clean;

  if (PITI_ALIASES.includes(clean)) {
    const found = players.find(
      (player) =>
        PITI_ALIASES.includes(player.name.toLowerCase()) ||
        PITI_ALIASES.includes(player.nickname.toLowerCase()),
    );
    if (found) return found;
  }

  return players.find((player) => {
    const aliases = [player.name, ...player.nickname.split(/[|,/]/)].map((alias) => alias.trim().toLowerCase());
    return aliases.includes(clean) || aliases.includes(normalized);
  });
}

export function playerForMatchRow(row: Pick<MatchPlayer, "playerId" | "name">, players: Player[]): Player | undefined {
  return players.find((player) => player.id === row.playerId) ?? findPlayerByAlias(players, row.name);
}

export function matchRowBelongsToPlayer(row: Pick<MatchPlayer, "playerId" | "name">, player: Player, players: Player[]): boolean {
  return row.playerId === player.id || playerForMatchRow(row, players)?.id === player.id;
}

export function confirmedCountsByPlayer(rows: MatchPlayer[], players: Player[]) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.attendanceStatus !== "confirmed") continue;
    const player = playerForMatchRow(row, players);
    if (player) counts.set(player.id, (counts.get(player.id) ?? 0) + 1);
  }
  return counts;
}

export function isMonthlyMatchRow(row: Pick<MatchPlayer, "playerId" | "name" | "note">, players: Player[], monthKey: string, monthlyPayments: MonthlyPayment[]): boolean {
  // Roster is canonical when the player is known; the "mensualidad" note is only
  // a fallback for unresolved rows (avoids a stale note faking a MENSUAL badge).
  const player = playerForMatchRow(row, players);
  if (player) return isPlayerMonthlyForMonth(player.id, monthKey, players, monthlyPayments);
  return row.note.toLowerCase().includes("mensualidad");
}

export function sortRowsMonthlyFirst(rows: MatchPlayer[], players: Player[], monthKey: string, monthlyPayments: MonthlyPayment[]) {
  return [...rows].sort((a, b) => {
    const monthlyA = isMonthlyMatchRow(a, players, monthKey, monthlyPayments) ? 0 : 1;
    const monthlyB = isMonthlyMatchRow(b, players, monthKey, monthlyPayments) ? 0 : 1;
    if (monthlyA !== monthlyB) return monthlyA - monthlyB;
    return whatsappOrderFor(a) - whatsappOrderFor(b) || a.name.localeCompare(b.name);
  });
}

export function syncSavedPlayer(data: SifupData, updated: Player, guestName?: string): SifupData {
  const nextData = upsertPlayer(data, updated);
  return {
    ...nextData,
    matchPlayers: nextData.matchPlayers.map((mp) => {
      if (guestName && mp.playerId == null && mp.name.toLowerCase() === guestName.toLowerCase()) {
        return { ...mp, playerId: updated.id, name: updated.name, updatedAt: updated.updatedAt };
      }
      if (mp.playerId === updated.id) {
        return { ...mp, name: updated.name, updatedAt: updated.updatedAt };
      }
      return mp;
    }),
  };
}

export function newId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function newMatchId(date: string, existingIds: Iterable<string> = []) {
  const taken = new Set(existingIds);
  const base = `match-${date}`;
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) suffix++;
  return `${base}-${suffix}`;
}

export function newPlayerId(name: string, existingIds: Iterable<string> = []) {
  const taken = new Set(existingIds);
  const slug = name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const base = `player-${slug || "jugador"}`;
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) suffix++;
  return `${base}-${suffix}`;
}

export function nextMatch(matches: Match[], now = new Date()) {
  return upcomingDashboardMatch(matches, now) ?? matches
    .filter(match => match.status !== "suspended")
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))[0];
}

export function adjacentMatches(matches: Match[], matchId: string) {
  const sorted = [...matches].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  const index = sorted.findIndex((item) => item.id === matchId);
  return {
    previous: index > 0 ? sorted[index - 1] : undefined,
    next: index >= 0 && index < sorted.length - 1 ? sorted[index + 1] : undefined,
  };
}

export function upsertMatch(data: SifupData, match: Match) {
  const matches = data.matches.some((item) => item.id === match.id)
    ? data.matches.map((item) => (item.id === match.id ? match : item))
    : [match, ...data.matches];
  return { ...data, matches };
}

export function replaceMatchPlayers(data: SifupData, matchId: string, rows: MatchPlayer[]) {
  return {
    ...data,
    matchPlayers: [
      ...data.matchPlayers.filter((item) => item.matchId !== matchId),
      ...rows,
    ],
  };
}

export function sortByWhatsappOrder<Row extends Pick<MatchPlayer, "id" | "name" | "whatsappOrder">>(rows: Row[]) {
  return [...rows].sort((a, b) => {
    const orderA = whatsappOrderFor(a);
    const orderB = whatsappOrderFor(b);
    if (orderA !== orderB) return orderA - orderB;
    return a.name.localeCompare(b.name);
  });
}

export function whatsappOrderFor(row: Pick<MatchPlayer, "id" | "whatsappOrder">) {
  const orderFromId = Number(row.id.match(/-player-(\d+)$/)?.[1] ?? 0);
  return row.whatsappOrder || orderFromId || Number.MAX_SAFE_INTEGER;
}

type RosterCloseRow = Pick<MatchPlayer, "id" | "matchId" | "name" | "whatsappOrder" | "attendanceStatus"> & { rosterPriority?: boolean };
export type RosterCloseChoice = "include" | "exclude";

export function rosterWaitlistRows<Row extends RosterCloseRow>(rows: Row[]) {
  return sortByWhatsappOrder(rows.filter((row) => ["waitlist", "galleta", "banca"].includes(row.attendanceStatus))
    .sort((left, right) => left.id.localeCompare(right.id)))
    .sort((a, b) => Number(!!b.rosterPriority) - Number(!!a.rosterPriority));
}

export function prioritizedRows(rows: MatchPlayer[], players: Player[], month: string, payments: MonthlyPayment[]) {
  return rows.map(row => ({ ...row, rosterPriority: row.rosterPriority ?? isMonthlyMatchRow(row, players, month, payments) }));
}

export function skipsOfficial(previous: Pick<MatchPlayer, "id" | "attendanceStatus">[], next: RosterCloseRow[]) {
  const confirmed = new Set(previous.filter(row => row.attendanceStatus === "confirmed").map(row => row.id));
  return rosterWaitlistRows(next).some(row => row.rosterPriority) &&
    next.some(row => row.attendanceStatus === "confirmed" && !confirmed.has(row.id) && !row.rosterPriority);
}

export function rosterCloseProposal(match: Pick<Match, "id" | "status" | "matchFormat" | "squadTarget">, rows: RosterCloseRow[]) {
  const squadTarget = squadTargetFor(match);
  const matchRows = rows.filter((row) => row.matchId === match.id);
  const confirmedIds = matchRows.filter((row) => row.attendanceStatus === "confirmed").map((row) => row.id).sort();
  const waiting = rosterWaitlistRows(matchRows);
  const vacancies = Math.max(0, squadTarget - confirmedIds.length);
  const selected = waiting.slice(0, vacancies).map(({ id, name }) => ({ id, name }));
  return {
    matchId: match.id,
    matchStatus: match.status,
    squadTarget,
    confirmedCount: confirmedIds.length,
    vacancies,
    waitingCount: waiting.length,
    selected,
    remainingVacancies: vacancies - selected.length,
    snapshot: JSON.stringify([match.id, match.status, squadTarget, confirmedIds, waiting.length, selected]),
  };
}

export type RosterCloseProposal = ReturnType<typeof rosterCloseProposal>;
export type RosterCloseResult =
  | { status: "closed"; proposal: RosterCloseProposal; playerUpdates: Pick<MatchPlayer, "id" | "attendanceStatus" | "updatedAt">[]; updatedAt: string }
  | { status: "changed"; proposal: RosterCloseProposal }
  | { status: "reload"; message: string };

export function planRosterClose(proposal: RosterCloseProposal, expectedSnapshot: string, choice: RosterCloseChoice, updatedAt: string) {
  if (!["open", "confirmed"].includes(proposal.matchStatus) || proposal.confirmedCount > proposal.squadTarget) {
    return { status: "reload" as const, message: "La convocatoria cambió. Recarga el partido antes de cerrar la lista." };
  }
  if (proposal.snapshot !== expectedSnapshot) {
    return proposal.selected.length > 0
      ? { status: "changed" as const, proposal }
      : { status: "reload" as const, message: "La propuesta ya no aplica. Recarga el partido antes de cerrar la lista." };
  }
  return {
    status: "ready" as const,
    playerUpdates: choice === "include" ? proposal.selected.map(({ id }) => ({ id, attendanceStatus: "confirmed" as const, updatedAt })) : [],
    matchUpdate: { status: "roster_locked" as const, updatedAt },
  };
}

export type PlayerMonthlyContext = {
  monthKey: string;
  isMonthly: boolean;
  // "roster": a monthly roster exists for that month and it is authoritative (even if unpaid).
  // "global": no roster was ever set for that month, so the player's default plan decides.
  source: "roster" | "global";
};

// Canonical mensual check: if a roster exists for the month, membership there
// decides (regardless of payment status); otherwise falls back to the global plan.
export function playerMonthlyContext(playerId: string, monthKey: string, players: Player[], monthlyPayments: SifupData["monthlyPayments"]): PlayerMonthlyContext {
  const hasRosterForMonth = monthlyPayments.some((payment) => payment.monthKey === monthKey);
  if (hasRosterForMonth) {
    return {
      monthKey,
      isMonthly: monthlyPayments.some((payment) => payment.playerId === playerId && payment.monthKey === monthKey),
      source: "roster",
    };
  }
  return {
    monthKey,
    isMonthly: players.find((player) => player.id === playerId)?.paymentPlan === "monthly",
    source: "global",
  };
}

export function isPlayerMonthlyForMonth(playerId: string, monthKey: string, players: Player[], monthlyPayments: SifupData["monthlyPayments"]) {
  return playerMonthlyContext(playerId, monthKey, players, monthlyPayments).isMonthly;
}

export function upsertResult(data: SifupData, result: MatchResult) {
  const results = data.results.some((item) => item.matchId === result.matchId)
    ? data.results.map((item) => (item.matchId === result.matchId ? result : item))
    : [...data.results, result];
  return { ...data, results };
}

export function upsertPlayer(data: SifupData, player: Player) {
  const players = data.players.some((item) => item.id === player.id)
    ? data.players.map((item) => (item.id === player.id ? player : item))
    : [...data.players, player];
  return { ...data, players };
}

export function summarizeMatch(players: MatchPlayer[]) {
  const confirmed = players.filter((item) => item.attendanceStatus === "confirmed");
  // Inconsistencia resuelta: unpaidCount, paidCount y promisedCount abarcan a todos los jugadores activos/no-out
  // para que si pendingAmount > 0 (ej. galletas en lista de espera o banca con saldo pendiente),
  // unpaidCount refleje de manera consistente la cantidad de jugadores que adeudan el monto.
  const payablePlayers = players.filter((item) => item.attendanceStatus !== "out");
  return {
    confirmedCount: confirmed.length,
    paidCount: payablePlayers.filter((item) => item.paymentStatus === "paid").length,
    unpaidCount: payablePlayers.filter((item) => item.paymentStatus === "unpaid" && (item.amountDue > item.amountPaid || item.amountDue > 0)).length,
    promisedCount: payablePlayers.filter((item) => item.paymentStatus === "promised").length,
    totalExpected: payablePlayers.reduce((sum, item) => sum + item.amountDue, 0),
    totalCollected: payablePlayers.reduce((sum, item) => sum + item.amountPaid, 0),
    pendingAmount: payablePlayers.reduce((sum, item) => sum + Math.max(item.amountDue - item.amountPaid, 0), 0),
  };
}

const currency = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const monthFormatter = new Intl.DateTimeFormat("es-CL", { month: "long", year: "numeric" });

export function formatCurrency(value: number) {
  return currency.format(value);
}

export function shiftMonthKey(key: string, delta: number) {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(key: string) {
  const value = new Date(`${key}-10T12:00:00`);
  return monthFormatter.format(value);
}

export function paymentDueLabel(key: string) {
  return `10/${key.slice(5)}`;
}

export function monthlyPaymentFor(player: Player, month: string, existing?: MonthlyPayment): MonthlyPayment {
  if (existing) return existing;
  const now = new Date().toISOString();
  return {
    id: `monthly-${month}-${player.id}`,
    playerId: player.id,
    monthKey: month,
    expectedAmount: MONTHLY_AMOUNT,
    amountPaid: 0,
    paymentStatus: "unpaid",
    note: `Mensualidad ${monthLabel(month)}, vencimiento ${paymentDueLabel(month)}`,
    createdAt: now,
    updatedAt: now,
  };
}

export function upsertMonthlyPayment(payments: MonthlyPayment[], payment: MonthlyPayment) {
  return payments.some((item) => item.id === payment.id || (item.playerId === payment.playerId && item.monthKey === payment.monthKey))
    ? payments.map((item) => (item.id === payment.id || (item.playerId === payment.playerId && item.monthKey === payment.monthKey) ? payment : item))
    : [...payments, payment];
}

export type RosterRowUpdate = Pick<MatchPlayer, "id" | "amountDue" | "amountPaid" | "paymentStatus" | "note">;

export type RosterChangePlan = {
  rowUpdates: RosterRowUpdate[];
  unpaidGalletaCount: number;
  unpaidGalletaAmount: number;
  paidGalletaAmount: number;
  repricedCount: number;
  paidMonthlyAmount: number;
};

const MONTHLY_NOTE = /\s*mensualidad\s*/i;

export function rosterPlanFor(data: SifupData, player: Player, monthKey: string, monthly: boolean, cancelGalletas = true) {
  const payment = data.monthlyPayments.find(item => item.playerId === player.id && item.monthKey === monthKey);
  const playerRows = !monthly && !payment ? [] : data.matchPlayers.filter(row => {
    if (row.playerId != null) return row.playerId === player.id;
    // Una fila sin ficha solo puede cambiar de cobro si su alias es inequívoco.
    if (!row.name.trim() || !findPlayerByAlias([player], row.name)) return false;
    return !data.players.some(other => other.id !== player.id && findPlayerByAlias([other], row.name));
  });
  const plan = planRosterChange({ playerRows, matches: data.matches, monthKey, monthly, payment, cancelGalletas });
  return { payment, plan };
}

// Cobros de un jugador al cambiar su condicion mensual/galleta en un mes.
// `playerRows` son solo las filas del jugador; se filtran por mes y se ignoran las "out".
export function planRosterChange({
  playerRows,
  matches,
  monthKey,
  monthly,
  payment,
  cancelGalletas = true,
}: {
  playerRows: MatchPlayer[];
  matches: Match[];
  monthKey: string;
  monthly: boolean;
  payment?: MonthlyPayment;
  cancelGalletas?: boolean;
}): RosterChangePlan {
  const monthMatchIds = new Set(matches.filter((match) => (match.date?.slice(0, 7) ?? match.monthKey) === monthKey && match.status !== "suspended").map((match) => match.id));
  const rows = playerRows.filter((row) => monthMatchIds.has(row.matchId) && row.attendanceStatus !== "out");
  const plan: RosterChangePlan = { rowUpdates: [], unpaidGalletaCount: 0, unpaidGalletaAmount: 0, paidGalletaAmount: 0, repricedCount: 0, paidMonthlyAmount: 0 };

  if (monthly) {
    for (const row of rows) {
      plan.paidGalletaAmount += row.amountPaid;
      const pending = Math.max(row.amountDue - row.amountPaid, 0);
      if (pending <= 0) continue;
      plan.unpaidGalletaCount += 1;
      plan.unpaidGalletaAmount += pending;
      if (!cancelGalletas) continue;
      // Si ya habia abonado algo, se respeta lo pagado y solo se cancela el saldo.
      plan.rowUpdates.push({
        id: row.id,
        amountDue: row.amountPaid,
        amountPaid: row.amountPaid,
        paymentStatus: "paid",
        note: row.note.toLowerCase().includes("mensualidad") ? row.note : [row.note, "mensualidad"].filter(Boolean).join(" · "),
      });
    }
    return plan;
  }

  plan.paidMonthlyAmount = payment?.paymentStatus === "paid" ? payment.amountPaid : 0;
  for (const row of rows) {
    if (row.attendanceStatus !== "confirmed" || row.amountDue > 0 || row.amountPaid > 0) continue;
    plan.repricedCount += 1;
    plan.rowUpdates.push({
      id: row.id,
      amountDue: PER_MATCH_AMOUNT,
      amountPaid: 0,
      paymentStatus: "unpaid",
      note: row.note.replace(MONTHLY_NOTE, " ").trim(),
    });
  }
  return plan;
}
