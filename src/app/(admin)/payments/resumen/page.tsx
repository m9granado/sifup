import { PaymentsSummary } from "@/components/admin/PaymentsSummary";
import { getClientSifupData } from "@/lib/client-sifup-data";
import { requirePermission } from "@/lib/auth";
import { currentMonthKey } from "@/lib/store";

export default async function Page({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date } = await searchParams;
  const monthKey = date && /^\d{4}-\d{2}$/.test(date) ? date : currentMonthKey();
  await requirePermission("payments");
  const data = await getClientSifupData();
  return <PaymentsSummary data={data} monthKey={monthKey} canEdit={true} />;
}
