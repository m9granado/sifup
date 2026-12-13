import { PlayerDetailPage } from "@/components/admin/PlayersView";
import { getPlayerPageProps } from "@/lib/client-sifup-data";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PlayerDetailPage {...await getPlayerPageProps(id)} />;
}
