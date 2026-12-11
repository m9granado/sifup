import { MatchDetailPage } from "@/components/admin/MatchDetailView";
import { getClientSifupData } from "@/lib/client-sifup-data";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MatchDetailPage id={id} initialData={await getClientSifupData()} />;
}
