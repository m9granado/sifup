import { NewMatchPage } from "@/components/admin/MatchesView";
import { requirePermission } from "@/lib/auth";
import { getClientSifupData } from "@/lib/client-sifup-data";

export default async function Page() {
  await requirePermission("matches");
  return <NewMatchPage initialData={await getClientSifupData()} />;
}
