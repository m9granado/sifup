import { MatchesPage } from "@/components/admin/MatchesView";
import { getClientSifupData } from "@/lib/client-sifup-data";

export default async function Page() {
  return <MatchesPage initialData={await getClientSifupData()} />;
}
