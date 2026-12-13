import "server-only";
import { can } from "./permissions";
import { getCurrentUser, getPlayerLogin } from "./auth";
import { getSifupData } from "./repository";
import { projectSifupData } from "./sifup-projection";

export async function getClientSifupData() {
  const [user, data] = await Promise.all([getCurrentUser(), getSifupData()]);
  return projectSifupData(data, { contacts: can(user, "players") || can(user, "matches"), notes: can(user, "matches"), finances: can(user, "payments") });
}

export async function getPlayerPageProps(id: string) {
  const user = await getCurrentUser();
  const canManageLogins = can(user, "users");
  const [initialData, playerLogin] = await Promise.all([
    getClientSifupData(),
    canManageLogins ? getPlayerLogin(id) : null,
  ]);
  return { id, initialData, playerLogin, canManageLogins };
}
