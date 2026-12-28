import "server-only";
import { can } from "./permissions";
import { getCurrentUser, getPlayerLogin } from "./auth";
import { getSifupData } from "./repository";
import { projectSifupData } from "./sifup-projection";

export async function getClientSifupData() {
  const user = await getCurrentUser();
  const notes = can(user, "matches");
  const access = { contacts: notes || can(user, "players"), notes, finances: can(user, "payments") };
  return projectSifupData(await getSifupData(undefined, access), access);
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
