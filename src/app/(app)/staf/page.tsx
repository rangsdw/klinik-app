import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui-kit/page-header";
import { requireRole } from "@/lib/rbac";
import { STAFF_ROUTE } from "@/lib/roles";

export const metadata: Metadata = { title: "Dashboard staf" };

export default async function StaffDashboardPage() {
  const user = await requireRole("STAFF");
  if (user.staffType) {
    redirect(STAFF_ROUTE[user.staffType]);
  }
  return (
    <div className="space-y-8">
      <PageHeader
        title="Dashboard staf"
        description="Tipe staf Anda belum diatur. Hubungi admin."
      />
    </div>
  );
}
