import { PlayerDetailPage } from "@/components/admin/PlayersView";
import { getClientSifupData } from "@/lib/client-sifup-data";
import { getPlayerLogin, hasPermission } from "@/lib/auth";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const canManageLogins = await hasPermission("users");
  const playerLogin = canManageLogins ? await getPlayerLogin(id) : null;
  return (
    <PlayerDetailPage
      id={id}
      initialData={await getClientSifupData()}
      playerLogin={playerLogin}
      canManageLogins={canManageLogins}
    />
  );
}
