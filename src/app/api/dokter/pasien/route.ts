import { NextResponse } from "next/server";
import { apiRequireRole } from "@/lib/rbac";
import { getPatientsWithHistory } from "@/features/doctor/queries";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await apiRequireRole("DOCTOR");
  if (auth.response) return auth.response;

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
  const patients = await getPatientsWithHistory(q);

  return NextResponse.json(
    { patients },
    {
      headers: {
        "Cache-Control": "private, no-store",
      },
    },
  );
}
