export type Permission = "dashboard" | "matches" | "players" | "payments" | "standings" | "users";
export type SessionUser = { id: string; email: string; role: "admin" | "member"; permissions: Permission[] };

export function can(user: Pick<SessionUser, "role" | "permissions"> | null, permission: Permission) {
  return Boolean(user && (user.role === "admin" || user.permissions.includes(permission)));
}
