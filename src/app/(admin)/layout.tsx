import { AppShell } from "@/components/admin/AppShell";
import { getCurrentUser } from "@/lib/auth";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const access = user && { role: user.role, permissions: user.permissions };
  return (
    <AppShell access={access}>
      {children}
    </AppShell>
  );
}
