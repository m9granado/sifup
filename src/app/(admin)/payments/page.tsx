import { PaymentsPage } from "@/components/admin/PaymentsView";
import { getClientSifupData } from "@/lib/client-sifup-data";
import { requirePermission } from "@/lib/auth";

export default async function Page() {
  await requirePermission("payments");
  return <PaymentsPage initialData={await getClientSifupData()} />;
}
