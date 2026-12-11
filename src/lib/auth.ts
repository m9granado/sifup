import "server-only";

import { createHmac, timingSafeEqual, randomBytes, scryptSync } from "crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { getSql } from "@/lib/db";
import { resolveSessionSecret } from "@/lib/session-secret";

const COOKIE_NAME = "sifup_session";
export type Permission = "dashboard" | "matches" | "players" | "payments" | "standings" | "users";
export type SessionUser = { id: string; email: string; role: "admin" | "member"; permissions: Permission[] };

function getSecret() {
  return resolveSessionSecret(process.env.SESSION_SECRET, process.env.NODE_ENV);
}

function sign(value: string) {
  return createHmac("sha256", getSecret()).update(value).digest("hex");
}

function encodeSession(value: string) {
  return `${value}.${sign(value)}`;
}

function verifySession(token?: string): string | null {
  if (!token) return null;
  const [value, signature] = token.split(".");
  if (!value || !signature) return null;
  const expected = sign(value);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  return (
    actualBuffer.length === expectedBuffer.length &&
    timingSafeEqual(actualBuffer, expectedBuffer) &&
    value
  ) ? value : null;
}

async function findUser(id: string): Promise<SessionUser | null> {
  const { getSql, hasDatabaseUrl } = await import("@/lib/db");
  if (!hasDatabaseUrl()) return null;
  const sql = getSql();
  const rows = await sql<SessionUser[]>`
    select u.id, u.email, u.role,
      coalesce(array_agg(p.permission) filter (where p.permission is not null), '{}') as permissions
    from app_users u left join user_permissions p on p.user_id = u.id
    where u.id = ${id} and u.active = true group by u.id`;
  return rows[0] ?? null;
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const id = verifySession(cookieStore.get(COOKIE_NAME)?.value);
  return id ? findUser(id) : null;
}

export async function isAuthenticated() { return Boolean(await getCurrentUser()); }

export type PlayerLogin = { email: string; role: "admin" | "member"; active: boolean };

export async function ensurePlayerLoginSchema(sql: ReturnType<typeof getSql>) {
  await sql.unsafe(`
    alter table app_users add column if not exists player_id text references players(id) on delete set null;
    create unique index if not exists idx_app_users_player_id on app_users(player_id) where player_id is not null;
  `);
}

export async function getPlayerLogin(playerId: string): Promise<PlayerLogin | null> {
  const { getSql, hasDatabaseUrl } = await import("@/lib/db");
  if (!hasDatabaseUrl()) return null;
  const sql = getSql();
  try {
    const rows = await sql<PlayerLogin[]>`
      select email, role, active from app_users where player_id = ${playerId}
    `;
    return rows[0] ?? null;
  } catch {
    await ensurePlayerLoginSchema(sql);
    const rows = await sql<PlayerLogin[]>`
      select email, role, active from app_users where player_id = ${playerId}
    `;
    return rows[0] ?? null;
  }
}

export async function hasPermission(permission: Permission) {
  const user = await getCurrentUser();
  return Boolean(user && (user.role === "admin" || user.permissions.includes(permission)));
}

export async function requirePermission(permission: Permission) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "admin" && !user.permissions.includes(permission)) redirect("/dashboard");
  return user;
}

export const requireAdmin = () => requirePermission("matches");

export async function createSession(userId: string) {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, encodeSession(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function destroySession() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

export function validPassword(password: string, stored?: string) {
  if (!stored) {
    const expected = process.env.SIFUP_ADMIN_PASSWORD;
    if (!expected) return false;
    const actualBuf = Buffer.from(password);
    const expectedBuf = Buffer.from(expected);
    return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
  }
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const actual = scryptSync(password, salt, 64).toString("hex");
  return actual.length === hash.length && timingSafeEqual(Buffer.from(actual), Buffer.from(hash));
}
