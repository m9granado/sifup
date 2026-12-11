import { PlayersPage } from "@/components/admin/PlayersView";
import { getClientSifupData } from "@/lib/client-sifup-data";

export default async function Page() {
  return <PlayersPage initialData={await getClientSifupData()} />;
}
