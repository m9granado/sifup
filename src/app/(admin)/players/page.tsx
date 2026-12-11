import { PlayersPage } from "@/components/admin/PlayersView";
import { getSifupData } from "@/lib/repository";

export default async function Page() {
  return <PlayersPage initialData={await getSifupData()} />;
}
