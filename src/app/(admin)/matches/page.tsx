import { MatchesPage } from "@/components/admin/MatchesView";
import { getSifupData } from "@/lib/repository";

export default async function Page() {
  return <MatchesPage initialData={await getSifupData()} />;
}
