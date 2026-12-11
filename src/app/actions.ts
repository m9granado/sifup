"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSession, destroySession, validPassword, requirePermission, hasPermission, ensurePlayerLoginSchema } from "@/lib/auth";
import { getSql, hasDatabaseUrl } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { randomUUID } from "crypto";
import {
  clearMatchFinalStanding,
  closeMatchRoster,
  finishMatchGame,
  saveClubExpense,
  saveMatchPlayers,
  saveMatchTeams,
  saveMatchWithPlayers,
  saveMonthlyPayment,
  savePlayer,
  setMatchFinalStanding,
  setMatchPlayerPaymentStatus,
  startMatchGame,
  updateMatchGameScore,
  mergePlayers as repositoryMergePlayers,
} from "@/lib/repository";
import { revalidateSifupViews, setMonthlyRoster, updateMatch, type UpdateMatchInput } from "@/lib/sifup-service";
import { linkCourtPayment } from "@/lib/court-payment-service";
import type { CourtPaymentInput } from "@/lib/court-payments";
import type { RosterCloseChoice } from "@/lib/store";
import type { ClubExpense, Match, MatchGame, MatchPlayer, MatchResult, MatchTeam, MonthlyPayment, Player } from "@/lib/types";

export type LoginState = { error: string };

export async function loginAction(_state: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!hasDatabaseUrl()) return { error: "No hay una conexión de base de datos configurada." };
  const sql = getSql();
  let users = await sql<Array<{ id: string; password_hash: string }>>`select id, password_hash from app_users where email = ${email} and active = true`;
  // Bootstrap the first administrator once from env vars, then all access is database-driven.
  if (!users[0] && process.env.SIFUP_ADMIN_EMAIL && email === process.env.SIFUP_ADMIN_EMAIL.trim().toLowerCase() && validPassword(password)) {
    const id = randomUUID();
    await sql`insert into app_users (id, email, password_hash, role) values (${id}, ${email}, ${hashPassword(password)}, 'admin') on conflict (email) do nothing`;
    users = await sql<Array<{ id: string; password_hash: string }>>`select id, password_hash from app_users where email = ${email} and active = true`;
  }
  if (!users[0] || !validPassword(password, users[0].password_hash)) return { error: "Correo o contraseña incorrectos." };
  await createSession(users[0].id);
  redirect("/dashboard");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

export async function saveMatchAction(match: Match, rows: MatchPlayer[], teams?: MatchTeam[]) {
  await requirePermission("matches");
  await saveMatchWithPlayers(match, rows, teams, await hasPermission("payments"));
  revalidateSifupViews(match.id);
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

async function setPlayerLoginPermissions(sql: ReturnType<typeof getSql>, userId: string, role: "admin" | "member") {
  await sql`delete from user_permissions where user_id = ${userId}`;
  if (role === "admin") {
    await sql`
      insert into user_permissions (user_id, permission)
      select ${userId}, permission
      from unnest(array['dashboard', 'matches', 'players', 'payments', 'standings', 'users']::text[]) as permission
    `;
  }
}

export async function savePlayerLoginAction(playerId: string, input: PlayerLoginInput) {
  await requirePermission("users");
  if (!hasDatabaseUrl()) throw new Error("No hay una conexión de base de datos configurada.");
  const email = input.email.trim().toLowerCase();
  if (!email) throw new Error("El email es obligatorio.");
  const sql = getSql();
  await ensurePlayerLoginSchema(sql);

  try {
    const existing = await sql<Array<{ id: string }>>`select id from app_users where player_id = ${playerId}`;

    if (existing[0]) {
      if (input.password) {
        await sql`
          update app_users
          set email = ${email}, role = ${input.role}, active = ${input.active}, password_hash = ${hashPassword(input.password)}, updated_at = now()
          where id = ${existing[0].id}
        `;
      } else {
        await sql`
          update app_users
          set email = ${email}, role = ${input.role}, active = ${input.active}, updated_at = now()
          where id = ${existing[0].id}
        `;
      }
      await setPlayerLoginPermissions(sql, existing[0].id, input.role);
    } else {
      if (!input.password) throw new Error("El password es obligatorio para crear el acceso.");
      const id = randomUUID();
      await sql`
        insert into app_users (id, email, password_hash, role, active, player_id)
        values (${id}, ${email}, ${hashPassword(input.password)}, ${input.role}, ${input.active}, ${playerId})
      `;
      await setPlayerLoginPermissions(sql, id, input.role);
    }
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
  await ensurePlayerLoginSchema(sql);
  await sql`delete from app_users where player_id = ${playerId}`;
  revalidatePath(`/players/${playerId}`);
}
