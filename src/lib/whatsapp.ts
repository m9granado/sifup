import type { Match, MatchPlayer, MatchResult, MatchTeam, MonthlyPayment, Player } from "./types";
import { comparePositions } from "./standings";
import { playerForMatchRow, formatCurrency, isMonthlyMatchRow, sortByWhatsappOrder, sortRowsMonthlyFirst, whatsappOrderFor } from "./store";
import { PUBLIC_BASE_URL, squadTargetFor } from "./sifup-constants";

const monthNames = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

export function matchSummaryMessage(match: Match, rows: MatchPlayer[], players: Player[], monthlyPayments: MonthlyPayment[]) {
  const squadTarget = squadTargetFor(match);
  const confirmed = sortRowsMonthlyFirst(rows.filter((row) => row.attendanceStatus === "confirmed"), players, match.monthKey, monthlyPayments);
  const official = confirmed.slice(0, squadTarget);
  const overflow = confirmed.slice(squadTarget);

  const galletas = sortByWhatsappOrder(rows.filter((row) => row.attendanceStatus === "galleta" || (row.attendanceStatus === "waitlist" && !row.note.toLowerCase().includes("banca"))));
  const bench = [
    ...sortByWhatsappOrder(rows.filter((row) => row.attendanceStatus === "banca" || (row.attendanceStatus === "waitlist" && row.note.toLowerCase().includes("banca")))),
    ...overflow,
  ];
  const out = sortByWhatsappOrder(rows.filter((row) => row.attendanceStatus === "out"));

  const matchDate = new Date(`${match.date}T12:00:00`);
  const dayNames = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  const rawDayOfWeek = dayNames[matchDate.getDay()] ?? "Martes";
  const dayOfWeek = rawDayOfWeek.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); // "Martes", "Miercoles"
  const dayNum = matchDate.getDate();
  const monthName = monthNames[matchDate.getMonth()] ?? "Septiembre";
  const timeFormatted = match.time.length <= 2 ? `${match.time.padStart(2, "0")}:00` : match.time.slice(0, 5);

  const header = `*SIFUP · Fútbol de ${dayOfWeek.toLowerCase()}*`;
  const dateTime = `📅 ${dayOfWeek} ${dayNum} ${monthName} · 🕘 ${timeFormatted} hrs`;
  const location = match.location;

  const slotCount = Math.max(squadTarget, official.length);
  const playerLines = Array.from({ length: slotCount }, (_, index) => {
    const player = official[index];
    const num = String(index + 1).padStart(2, " ");
    if (!player) return `${num}· `;
    const isGalleta = typeof match.totalCost === "number" && !isMonthlyMatchRow(player, players, match.monthKey, monthlyPayments);
    return `${num}· ${player.name}${isGalleta ? " 🍪" : ""}`;
  });

  const MIN_SLOTS = 3;
  const benchSlots = Math.max(bench.length, MIN_SLOTS);
  const benchLines = Array.from({ length: benchSlots }, (_, index) => {
    const row = bench[index];
    return row ? `${index + 1}· ${row.name}${typeof match.totalCost === "number" && !isMonthlyMatchRow(row, players, match.monthKey, monthlyPayments) ? " 🍪" : ""}` : `${index + 1}.`;
  });
  const benchBlock = `*Banca* 🪑🪑🪑\n${benchLines.join("\n")}`;

  const outSlots = Math.max(out.length, MIN_SLOTS);
  const outLines = Array.from({ length: outSlots }, (_, index) => {
    const row = out[index];
    return row ? `${index + 1}· ${row.name}` : `${index + 1}.`;
  });
  const outBlock = `❌ *No pueden:*\n${outLines.join("\n")}`;

  const galletasBlock = galletas.length > 0
    ? `🍪 *Galletas abiertas*\n${galletas.map((row, index) => `${index + 1}· ${row.name} 🍪`).join("\n")}\n\n`
    : "";

  // Lista cerrada: título inequívoco y sin bloques de banca/ausentes vacíos
  // que insinúen que todavía se puede sumar gente.
  const isLocked = match.status === "roster_locked";
  const title = isLocked ? `🔒 *LISTA CERRADA* (${official.length}/${squadTarget})` : `*Jugadores (${Math.min(confirmed.length, squadTarget)}/${squadTarget})*`;
  const benchBlockFinal = isLocked ? (bench.length > 0 ? `\n${benchBlock}\n` : "") : `\n${galletasBlock}${benchBlock}\n\n`;
  const outBlockFinal = isLocked ? "" : `${outBlock}\n\n\n`;

  return `${header}
${dateTime}
${location}

${title}
${playerLines.join("\n")}
${benchBlockFinal}
${outBlockFinal}🔗 Ver partido:
${shortMatchUrl(match)}`;
}

export function pendingPaymentsMessage(match: Match, players: MatchPlayer[]) {
  const pending = players.filter((player) => player.paymentStatus !== "paid");
  if (pending.length === 0) return `SIFUP - Pagos al dia para ${match.date}.`;
  return `SIFUP - Pagos pendientes ${match.date}\n${pending
    .map((player) => `- ${player.name}: ${formatCurrency(Math.max(player.amountDue - player.amountPaid, 0))} (${labelPayment(player.paymentStatus)})`)
    .join("\n")}`;
}

export function teamsMessage(match: Match, players: MatchPlayer[], knownPlayers: Player[], monthlyPayments: MonthlyPayment[]) {
  const confirmed = players.filter((player) => player.attendanceStatus === "confirmed");
  const byPosition = (a: MatchPlayer, b: MatchPlayer) => comparePositions(playerForMatchRow(a, knownPlayers), playerForMatchRow(b, knownPlayers));
  const teamA = sortByWhatsappOrder(confirmed.filter((player) => player.team === "A")).sort(byPosition);
  const teamB = sortByWhatsappOrder(confirmed.filter((player) => player.team === "B")).sort(byPosition);
  const playerLabel = (player: MatchPlayer) => `${typeof match.totalCost === "number" && !isMonthlyMatchRow(player, knownPlayers, match.monthKey, monthlyPayments) ? "🍪 " : ""}#${whatsappOrderFor(player)} ${player.name}`;
  return `SIFUP - Equipos ${match.date}\n\nEquipo Rojo:\n${teamA.map((player) => `- ${playerLabel(player)}`).join("\n") || "- Por asignar"}\n\nEquipo Amarillo:\n${teamB.map((player) => `- ${playerLabel(player)}`).join("\n") || "- Por asignar"}`;
}

export function royalTeamsMessage(match: Match, teams: MatchTeam[], players: MatchPlayer[], knownPlayers: Player[]) {
  const sortedTeams = [...teams].sort((a, b) => a.seq - b.seq);
  const blocks = sortedTeams.map((team) => {
    const teamPlayers = sortByWhatsappOrder(players.filter((player) => player.teamId === team.id)).sort((a, b) => comparePositions(playerForMatchRow(a, knownPlayers), playerForMatchRow(b, knownPlayers)));
    return `${team.name}:\n${teamPlayers.map((player) => `- #${whatsappOrderFor(player)} ${player.name}`).join("\n") || "- Por asignar"}`;
  });
  return `SIFUP - Rey de la Cancha ${match.date}\n\n${blocks.join("\n\n")}`;
}

export function finalResultMessage(match: Match, result?: MatchResult) {
  if (!result) return `SIFUP - Resultado pendiente para ${match.date}.`;
  const winner = result.winner === "draw" ? "Empate" : `Gana ${result.winner === "A" ? "Rojo" : "Amarillo"}`;
  return `SIFUP - Resultado final ${match.date}\nRojo ${result.scoreA} - ${result.scoreB} Amarillo\n${winner}${result.notes ? `\n${result.notes}` : ""}`;
}

export function standingsMessage(ranked: { rank: number; name: string; points: number; wins: number; draws: number; losses: number; winRate: number; played: number }[]) {
  const now = new Date();
  const monthLabel = `${monthNames[now.getMonth()]} ${now.getFullYear()}`;
  const lines = ranked.map((p) => `${p.rank}. ${p.name} — ${p.points} pts | ${p.wins}V-${p.draws}E-${p.losses}D | ${p.winRate}%`);
  return `SIFUP - Ranking ${monthLabel}\n\n${lines.join("\n")}`;
}

function labelPayment(status: MatchPlayer["paymentStatus"]) {
  if (status === "paid") return "pagado";
  if (status === "promised") return "prometido";
  return "no pagado";
}

export function shortMatchCode(match: Match) {
  return match.date.slice(5).replace("-", "");
}

export function shortMatchUrl(match: Match) {
  return `${PUBLIC_BASE_URL}/m/${shortMatchCode(match)}`;
}
