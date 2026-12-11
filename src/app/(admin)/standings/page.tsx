import { StandingsPage } from "@/components/admin/StandingsView";
import { getSifupData } from "@/lib/repository";

export default async function Page() {
  return <StandingsPage initialData={await getSifupData()} />;
}
