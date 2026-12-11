import { NewMatchPage } from "@/components/admin/MatchesView";
import { requireAdmin } from "@/lib/auth";
import { getClientSifupData } from "@/lib/client-sifup-data";

export default async function Page() {
  await requireAdmin();
  return <NewMatchPage initialData={await getClientSifupData()} />;
}
