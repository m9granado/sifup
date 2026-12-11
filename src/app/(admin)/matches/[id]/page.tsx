import { MatchDetailPage } from "@/components/admin/MatchDetailView";
import { getSifupData } from "@/lib/repository";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MatchDetailPage id={id} initialData={await getSifupData()} />;
}
