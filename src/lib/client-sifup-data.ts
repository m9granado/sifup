import "server-only";
import { getCurrentUser } from "./auth";
import { getSifupData } from "./repository";
import { projectSifupData } from "./sifup-projection";

export async function getClientSifupData() {
  const [user, data] = await Promise.all([getCurrentUser(), getSifupData()]);
  const allowed = (permission: "players" | "matches" | "payments") => Boolean(user && (user.role === "admin" || user.permissions.includes(permission)));
  return projectSifupData(data, { contacts: allowed("players") || allowed("matches"), notes: allowed("matches"), finances: allowed("payments") });
}
