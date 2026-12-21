import { isMonthlyMatchRow } from "./store";
import type { SifupData } from "./types";

/** Only explicitly listed fields may cross the server/client boundary. */
export function projectSifupData(data: SifupData, access: { contacts: boolean; finances: boolean; notes: boolean }): SifupData {
  const { contacts, finances, notes } = access;
  const months = new Map(data.matches.map(m => [m.id, m.monthKey]));
  return {
    matches: data.matches.map(m => ({ id: m.id, date: m.date, time: m.time, location: m.location, status: m.status, weekLabel: m.weekLabel, monthKey: m.monthKey, matchFormat: m.matchFormat, squadTarget: m.squadTarget, createdAt: m.createdAt, updatedAt: m.updatedAt, notes: notes ? m.notes : "", ...(finances ? { totalCost: m.totalCost, courtCost: m.courtCost, courtPrepaid: m.courtPrepaid } : {}) } as SifupData["matches"][number])),
    players: data.players.map(p => ({ id: p.id, name: p.name, nickname: p.nickname, phone: contacts ? p.phone : "", skillLevel: p.skillLevel, active: p.active, shortName: p.shortName, isGoalkeeper: p.isGoalkeeper, positionProfile: p.positionProfile, createdAt: p.createdAt, updatedAt: p.updatedAt, ...(finances ? { paymentPlan: p.paymentPlan } : {}) } as SifupData["players"][number])),
    matchPlayers: data.matchPlayers.map(p => ({ id: p.id, matchId: p.matchId, playerId: p.playerId, name: p.name, phone: contacts ? p.phone : "", attendanceStatus: p.attendanceStatus, ...(notes && !finances ? { rosterPriority: isMonthlyMatchRow(p, data.players, months.get(p.matchId) ?? "", data.monthlyPayments) } : {}), note: notes ? p.note : "", team: p.team, teamId: p.teamId, whatsappOrder: p.whatsappOrder, goals: p.goals, createdAt: p.createdAt, updatedAt: p.updatedAt, ...(finances ? { paymentStatus: p.paymentStatus, amountDue: p.amountDue, amountPaid: p.amountPaid, paidAt: p.paidAt, paidDate: p.paidDate } : {}) } as SifupData["matchPlayers"][number])),
    results: data.results.map(r => ({ id: r.id, matchId: r.matchId, scoreA: r.scoreA, scoreB: r.scoreB, winner: r.winner, notes: notes ? r.notes : "" })),
    matchTeams: data.matchTeams.map(t => ({ id: t.id, matchId: t.matchId, name: t.name, color: t.color, seq: t.seq, finalRank: t.finalRank, createdAt: t.createdAt, updatedAt: t.updatedAt })),
    matchGames: data.matchGames.map(g => ({ id: g.id, matchId: g.matchId, seq: g.seq, homeTeamId: g.homeTeamId, awayTeamId: g.awayTeamId, waitingTeamId: g.waitingTeamId, scoreHome: g.scoreHome, scoreAway: g.scoreAway, status: g.status, startedAt: g.startedAt, endedAt: g.endedAt, endReason: g.endReason, winnerTeamId: g.winnerTeamId, createdAt: g.createdAt, updatedAt: g.updatedAt })),
    monthlyPayments: finances ? data.monthlyPayments.map(p => ({ id: p.id, playerId: p.playerId, monthKey: p.monthKey, expectedAmount: p.expectedAmount, amountPaid: p.amountPaid, paymentStatus: p.paymentStatus, note: p.note, paidAt: p.paidAt, paidDate: p.paidDate, createdAt: p.createdAt, updatedAt: p.updatedAt })) : [],
    clubExpenses: finances ? data.clubExpenses.map(e => ({ id: e.id, expenseDate: e.expenseDate, label: e.label, amount: e.amount, category: e.category, note: e.note, createdAt: e.createdAt, updatedAt: e.updatedAt })) : [],
    courtPayments: finances ? data.courtPayments?.map(p => ({ sourceMatchId: p.sourceMatchId, targetMatchId: p.targetMatchId, expenseId: p.expenseId, amount: p.amount })) : [],
    clubFinance: finances ? { id: data.clubFinance.id, bank: data.clubFinance.bank, account: data.clubFinance.account, email: data.clubFinance.email, rut: data.clubFinance.rut, courtCost: data.clubFinance.courtCost, prepaidCourts: data.clubFinance.prepaidCourts, prepaidTotal: data.clubFinance.prepaidTotal, notes: data.clubFinance.notes, createdAt: data.clubFinance.createdAt, updatedAt: data.clubFinance.updatedAt } : {} as SifupData["clubFinance"],
  };
}
