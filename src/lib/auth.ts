import "server-only";

import { can, type Permission, type SessionUser } from "@/lib/permissions";
import { packToken, unpackToken } from "@/lib/oauth";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSql, hasDatabaseUrl } from "@/lib/db";
import { validPassword } from "@/lib/password";

const COOKIE_NAME = "sifup_session";
const SESSION_SECONDS = 30 * 24 * 60 * 60;

async function findUser(id: string): Promise<SessionUser | null> {
  if (!hasDatabaseUrl()) return null;
  const sql = getSql();
  const rows = await sql<SessionUser[]>`
    select u.id, u.email, u.role,
      coalesce(array_agg(p.permission) filter (where p.permission is not null), '{}') as permissions
    from app_users u left join user_permissions p on p.user_id = u.id
    where u.id = ${id} and u.active = true group by u.id`;
  return rows[0] ?? null;
}

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const cookieStore = await cookies();
  const session = unpackToken<{ userId: string; exp: number }>(cookieStore.get(COOKIE_NAME)?.value, "session");
  return session?.userId && Number.isFinite(session.exp) ? findUser(session.userId) : null;
});

export async function isAuthenticated() { return Boolean(await getCurrentUser()); }

export type PlayerLogin = { email: string; role: "admin" | "member"; active: boolean };

export async function getPlayerLogin(playerId: string): Promise<PlayerLogin | null> {
  if (!hasDatabaseUrl()) return null;
  const [login] = await getSql()<PlayerLogin[]>
    `select email, role, active from app_users where player_id = ${playerId}`;
  return login ?? null;
}

export async function authenticateUser(form: FormData) {
  const email = form.get("email");
  const password = form.get("password");
  if (typeof email !== "string" || !email.trim() || typeof password !== "string" || !password || !hasDatabaseUrl()) return null;
  const [user] = await getSql()<Array<Pick<SessionUser, "id" | "role"> & { password_hash: string }>>`
    select id, role, password_hash from app_users where email = ${email.trim().toLowerCase()} and active = true`;
  if (!user || !validPassword(password, user.password_hash)) return null;
  return { id: user.id, role: user.role };
}

export async function isActiveAdmin(id: string) {
  return Boolean(id && (await findUser(id))?.role === "admin");
}

export async function authorizeMcp(request: Request) {
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return false;
  const grant = unpackToken<{ userId: string }>(header.slice(7), "access");
  return !!grant && isActiveAdmin(grant.userId);
}

export async function hasPermission(permission: Permission) {
  return can(await getCurrentUser(), permission);
}

export async function requirePermission(permission: Permission) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!can(user, permission)) redirect("/dashboard");
  return user;
}

export async function createSession(userId: string) {
  const cookieStore = await cookies();
  const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  cookieStore.set(COOKIE_NAME, packToken({ userId, exp }, "session"), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
}

export async function destroySession() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}
