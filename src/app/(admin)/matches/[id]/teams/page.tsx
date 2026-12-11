import { TeamsPage } from "@/components/admin/TeamsView";
import { getSifupData } from "@/lib/repository";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TeamsPage id={id} initialData={await getSifupData()} />;
}
