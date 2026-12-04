import type { Metadata } from "next";
import { AlertTriangle, CalendarClock, FlaskConical, Pill, Syringe, Tablets } from "lucide-react";
import { requireRole } from "@/lib/rbac";
import { getMedicinesList } from "@/features/doctor/queries";
import { getMedicineImageUrl } from "@/features/pharmacy/medicine-image";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui-kit/status-badge";
import { StatCard } from "@/components/ui-kit/stat-card";

export const metadata: Metadata = { title: "Stok Obat · Dokter" };

function getDosageIcon(dosageForm: string) {
  const f = dosageForm.toLowerCase();
  if (f.includes("sirup") || f.includes("botol") || f.includes("cair") || f.includes("tetes")) {
    return FlaskConical;
  }
  if (f.includes("injeksi") || f.includes("suntik") || f.includes("ampul")) {
    return Syringe;
  }
  if (f.includes("tablet") || f.includes("kaplet")) {
    return Tablets;
  }
  return Pill;
}

export default async function DoctorMedicinesPage() {
  await requireRole("DOCTOR");
  const medicines = await getMedicinesList();

  const now = new Date();
  const soon = new Date(now.getTime() + 30 * 86400000);

  const availableCount = medicines.filter((m) => m.stock > 0).length;
  const lowStockCount = medicines.filter((m) => m.stock <= m.minimumStock).length;
  const expiringCount = medicines.filter(
    (m) => m.nearestExpiry && new Date(m.nearestExpiry) <= soon,
  ).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink-strong">Katalog &amp; Stok Obat</h1>
        <p className="text-sm text-ink-soft">
          Informasi ketersediaan obat dan sediaan farmasi untuk peresepan e-resep dokter.
        </p>
      </div>

      {/* 3 Stat Card Ringkas */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Obat Tersedia"
          value={availableCount}
          icon={Pill}
          hint="Obat aktif siap diresepkan"
        />
        <StatCard
          label="Stok Menipis"
          value={lowStockCount}
          icon={AlertTriangle}
          hint="Stok di bawah atau sama dengan minimum"
        />
        <StatCard
          label="Mendekati Kadaluarsa"
          value={expiringCount}
          icon={CalendarClock}
          hint="Batch aktif kedaluwarsa dalam 30 hari"
        />
      </div>

      {medicines.length === 0 ? (
        <Card className="border-line border-dashed bg-paper/40 py-16 text-center">
          <CardContent>
            <Pill className="mx-auto size-12 text-ink-muted mb-3" />
            <h3 className="text-base font-semibold text-ink-strong">Katalog Obat Kosong</h3>
            <p className="text-sm text-ink-soft max-w-sm mx-auto mt-1">
              Belum ada data obat yang terdaftar di sistem farmasi klinik.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {medicines.map((m) => {
            const isOutOfStock = m.stock <= 0;
            const isLowStock = !isOutOfStock && m.stock <= m.minimumStock;
            const Icon = getDosageIcon(m.dosageForm);
            const imageUrl = getMedicineImageUrl(m.code, m.name, m.imageUrl);
            const expiryText = m.nearestExpiry
              ? new Date(m.nearestExpiry).toLocaleDateString("id-ID", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                  timeZone: "UTC",
                })
              : "-";

            return (
              <article
                key={m.id}
                className="border-line bg-surface shadow-card hover:border-primary-300 flex flex-col overflow-hidden rounded-2xl border transition-all"
              >
                <div className="bg-paper/80 border-line relative flex h-36 items-center justify-center border-b p-3">
                  {imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={imageUrl}
                      alt={m.name}
                      className="max-h-28 w-auto max-w-full object-contain drop-shadow-xs"
                    />
                  ) : (
                    <div className="bg-surface border-primary-100 flex size-16 items-center justify-center rounded-2xl border shadow-xs">
                      <Icon aria-hidden="true" className="text-primary-700 size-8" />
                    </div>
                  )}

                  <div className="absolute top-3 right-3">
                    {isOutOfStock ? (
                      <StatusBadge variant="danger">Habis</StatusBadge>
                    ) : isLowStock ? (
                      <StatusBadge variant="warning">Menipis</StatusBadge>
                    ) : (
                      <StatusBadge variant="success">Tersedia</StatusBadge>
                    )}
                  </div>

                  <span className="border-line bg-surface text-ink-muted absolute bottom-2.5 left-3 rounded-md border px-2 py-0.5 font-mono text-[10px]">
                    {m.code}
                  </span>
                </div>

                <div className="p-4 space-y-2.5">
                  <h3 className="text-ink-strong line-clamp-1 text-base font-bold" title={m.name}>
                    {m.name}
                  </h3>
                  <div className="text-ink-soft space-y-1 text-xs">
                    <p className="flex items-center justify-between">
                      <span className="text-ink-muted">Stok :</span>
                      <span
                        className={
                          isOutOfStock
                            ? "text-danger-ink font-bold"
                            : isLowStock
                              ? "text-warning-ink font-bold"
                              : "text-ink-strong font-semibold"
                        }
                      >
                        {m.stock} {m.unit}
                      </span>
                    </p>
                    <p className="flex items-center justify-between">
                      <span className="text-ink-muted">Kadaluarsa :</span>
                      <span className="text-ink-strong font-medium">{expiryText}</span>
                    </p>
                    <p className="flex items-center justify-between">
                      <span className="text-ink-muted">Jenis :</span>
                      <span className="text-ink-strong font-medium">{m.dosageForm}</span>
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
