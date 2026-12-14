"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSession, destroySession, authenticateUser, requirePermission, hasPermission } from "@/lib/auth";
import { getSql, hasDatabaseUrl } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { randomUUID } from "crypto";
import {
  clearMatchFinalStanding,
  closeMatchRoster,
  finishMatchGame,
  saveClubExpense,
  saveMatchPlayers,
  saveMatchTeams,
  saveMatchWithPlayers,
  readBalanceRules,
  getSifupData,
  saveMonthlyPayment,
  savePlayer,
  savePosition,
  setMatchFinalStanding,
  setMatchPlayerPaymentStatus,
  startMatchGame,
  updateMatchGameScore,
  mergePlayers as repositoryMergePlayers,
} from "@/lib/repository";
import { revalidateSifupViews, setMonthlyRoster, updateMatch, type UpdateMatchInput } from "@/lib/sifup-service";
import { applyBalancedTeams, applyBalancedRoyalTeams, buildStandingsMap } from "@/lib/standings";
import { linkCourtPayment } from "@/lib/court-payment-service";
import type { CourtPaymentInput } from "@/lib/court-payments";
import type { RosterCloseChoice } from "@/lib/store";
import type { ClubExpense, Match, MatchGame, MatchPlayer, MatchResult, MatchTeam, MonthlyPayment, Player } from "@/lib/types";

export type LoginState = { error: string };

export async function loginAction(_state: LoginState, formData: FormData): Promise<LoginState> {
  const user = await authenticateUser(formData);
  if (!user) return { error: "Correo o contraseña incorrectos." };
  await createSession(user.id);
  redirect("/dashboard");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

export async function saveMatchAction(match: Match, rows: MatchPlayer[], teams?: MatchTeam[], autoAssign = false) {
  const user = await requirePermission("matches");
  const rules = autoAssign && rows.length ? await readBalanceRules(user.role !== "admin") : [];
  if (rules.length) {
    const data = await getSifupData();
    const standings = buildStandingsMap(data, match);
    rows = teams?.length === 3
      ? applyBalancedRoyalTeams(rows, data.players, standings, teams.map(t => t.id) as [string, string, string], rules)
      : applyBalancedTeams(rows, data.players, standings, undefined, rules);
  }
  await saveMatchWithPlayers(match, rows, teams, await hasPermission("payments"));
  revalidateSifupViews(match.id);
  if (autoAssign) return rows;
}

export async function updateMatchAction(input: UpdateMatchInput) {
  await requirePermission("matches");
  if (!(await hasPermission("payments"))) {
    const safeInput = { ...input };
    delete safeInput.courtCost;
    delete safeInput.courtPrepaid;
    await updateMatch(safeInput, false);
    revalidateSifupViews(input.matchId);
    return;
  }
  const result = await updateMatch(input);
  revalidateSifupViews(result.match.id);
  return result;
}

export async function closeMatchRosterAction(matchId: string, expectedSnapshot: string, choice: RosterCloseChoice) {
  await requirePermission("matches");
  if (typeof matchId !== "string" || !matchId.trim() || typeof expectedSnapshot !== "string" || !expectedSnapshot || !["include", "exclude"].includes(choice)) {
    throw new Error("La decisión de cierre no es válida.");
  }
  const result = await closeMatchRoster(matchId, expectedSnapshot, choice);
  if (result.status === "closed") revalidateSifupViews(matchId);
  return result;
}

export async function saveMatchTeamsAction(matchId: string, teams: MatchTeam[]) {
  await requirePermission("matches");
  await saveMatchTeams(teams);
  revalidateSifupViews(matchId);
}

export async function startMatchGameAction(matchId: string, game: Pick<MatchGame, "id" | "seq" | "homeTeamId" | "awayTeamId" | "waitingTeamId" | "startedAt" | "createdAt" | "updatedAt">) {
  await requirePermission("matches");
  await startMatchGame({ ...game, matchId });
  revalidateSifupViews(matchId);
}

export async function updateMatchGameScoreAction(matchId: string, gameId: string, scoreHome: number, scoreAway: number) {
  await requirePermission("matches");
  await updateMatchGameScore(gameId, scoreHome, scoreAway);
  revalidateSifupViews(matchId);
}

export async function finishMatchGameAction(matchId: string, gameId: string, payload: { scoreHome: number; scoreAway: number; endReason: MatchGame["endReason"]; winnerTeamId: string; endedAt: string }) {
  await requirePermission("matches");
  await finishMatchGame(gameId, payload);
  revalidateSifupViews(matchId);
}

export async function setMatchFinalStandingAction(matchId: string, ranks: { teamId: string; finalRank: 1 | 2 | 3 }[]) {
  await requirePermission("matches");
  await setMatchFinalStanding(ranks);
  revalidateSifupViews(matchId);
}

export async function clearMatchFinalStandingAction(matchId: string) {
  await requirePermission("matches");
  await clearMatchFinalStanding(matchId);
  revalidateSifupViews(matchId);
}

export async function saveMatchDetailAction(matchId: string, rows: MatchPlayer[], result?: MatchResult) {
  await requirePermission("matches");
  await saveMatchPlayers(matchId, rows, result, await hasPermission("payments"));
  revalidateSifupViews(matchId);
}

export async function setMatchPlayerPaymentStatusAction(rowId: string, status: "paid" | "unpaid") {
  await requirePermission("payments");
  await setMatchPlayerPaymentStatus(rowId, status);
  revalidateSifupViews();
}

export async function savePositionAction(id: string, profile: Player["positionProfile"]) {
  await requirePermission("players");
  await savePosition(id, profile);
  revalidateSifupViews();
}

export async function savePlayerAction(player: Player, guestName?: string) {
  await requirePermission("players");
  await savePlayer(player, guestName, await hasPermission("payments"));
  revalidateSifupViews();
}

export async function saveMonthlyPaymentAction(payment: MonthlyPayment) {
  await requirePermission("payments");
  await saveMonthlyPayment(payment);
  revalidateSifupViews();
}

export async function setMonthlyRosterAction(playerId: string, monthKey: string, monthly: boolean, cancelGalletas: boolean) {
  await requirePermission("payments");
  await setMonthlyRoster({ playerId, monthKey, monthly, cancelGalletas });
  revalidateSifupViews();
}

export async function addClubExpenseAction(expense: ClubExpense) {
  await requirePermission("payments");
  await saveClubExpense(expense);
  revalidateSifupViews();
}

export async function linkCourtPaymentAction(input: CourtPaymentInput & { dryRun?: boolean }) {
  await requirePermission("payments");
  await requirePermission("matches");
  return linkCourtPayment(input);
}

export async function mergePlayersAction(sourceId: string, targetId: string) {
  await requirePermission("users");
  await repositoryMergePlayers(sourceId, targetId);
  revalidateSifupViews();
}

export type PlayerLoginInput = { email: string; password?: string; role: "admin" | "member"; active: boolean };

export async function savePlayerLoginAction(playerId: string, input: PlayerLoginInput) {
  await requirePermission("users");
  if (!hasDatabaseUrl()) throw new Error("No hay una conexión de base de datos configurada.");
  const email = input.email.trim().toLowerCase();
  if (!email) throw new Error("El email es obligatorio.");
  const sql = getSql();

  try {
    const hash = input.password ? hashPassword(input.password) : null;
    await sql.begin(async (tx) => {
      const [existing] = await tx<Array<{ id: string; role: string }>>
        `select id, role from app_users where player_id = ${playerId} for update`;
      if (!existing) {
        if (!hash) throw new Error("La clave es obligatoria para crear el acceso.");
        await tx`insert into app_users (id, email, password_hash, role, active, player_id)
          values (${randomUUID()}, ${email}, ${hash}, ${input.role}, ${input.active}, ${playerId})`;
        return;
      }
      await tx`update app_users set email = ${email}, role = ${input.role}, active = ${input.active},
        password_hash = coalesce(${hash}, password_hash), updated_at = now() where id = ${existing.id}`;
      // Admins inherit all permissions from their role. Clear stale grants on role changes only.
      if (existing.role !== input.role) await tx`delete from user_permissions where user_id = ${existing.id}`;
    });
  } catch (err) {
    if (err instanceof Error && /unique/i.test(err.message)) {
      throw new Error("Ese email ya está en uso por otra cuenta.");
    }
    throw err;
  }

  revalidatePath(`/players/${playerId}`);
}

export async function removePlayerLoginAction(playerId: string) {
  await requirePermission("users");
  if (!hasDatabaseUrl()) throw new Error("No hay una conexión de base de datos configurada.");
  const sql = getSql();
  await sql`delete from app_users where player_id = ${playerId}`;
  revalidatePath(`/players/${playerId}`);
}
