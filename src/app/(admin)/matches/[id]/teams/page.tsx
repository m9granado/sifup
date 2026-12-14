import { adminTeamRules } from "@/app/team-rules";
import { TeamsPage } from "@/components/admin/TeamsView";
import { getClientSifupData } from "@/lib/client-sifup-data";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TeamsPage id={id} initialRules={await adminTeamRules()} initialData={await getClientSifupData()} />;
}
