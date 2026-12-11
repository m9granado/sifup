import { StandingsPage } from "@/components/admin/StandingsView";
import { getClientSifupData } from "@/lib/client-sifup-data";

export default async function Page() {
  return <StandingsPage initialData={await getClientSifupData()} />;
}
