import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FlaskConical,
  Package,
  PackagePlus,
  Pencil,
  Pill,
  Search,
  Syringe,
  Tablets,
} from "lucide-react";
import { db } from "@/lib/db";
import { jakartaTodayStr, parseDateOnlyUtc } from "@/lib/date";
import { requireStaffType } from "@/lib/rbac";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui-kit/empty-state";
import { PageHeader } from "@/components/ui-kit/page-header";
import { StatCard } from "@/components/ui-kit/stat-card";
import { StatusBadge } from "@/components/ui-kit/status-badge";
import { getMedicineImageUrl } from "@/features/pharmacy/medicine-image";

export const metadata: Metadata = { title: "Daftar Obat & Stok" };

const ERRORS: Record<string, string> = {
  invalid: "Input tidak valid. Periksa data dan ulangi.",
  duplicate: "Kode obat atau nomor batch bentrok dengan tanggal kedaluwarsa berbeda.",
  notfound: "Obat atau batch tidak ditemukan.",
  expired: "Tanggal kedaluwarsa harus lebih dari hari ini.",
  legacy: "Batch legacy belum diverifikasi.",
  stock: "Stok batch sudah berubah. Muat ulang halaman.",
  in_use: "Obat tidak dapat dinonaktifkan karena masih digunakan pada e-resep aktif yang belum diserahkan farmasi.",
  failed: "Gagal menyimpan data.",
};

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

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; error?: string; success?: string }>;
}) {
  await requireStaffType("PHARMACY");
  const p = await searchParams;
  const q = (p.q ?? "").trim().slice(0, 100);

  const fetchActiveMedicines = () =>
    db.medicine.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        stock: true,
        minimumStock: true,
        batches: {
          where: { quantity: { gt: 0 } },
          select: { batchNumber: true, expiryDate: true, quantity: true },
        },
      },
    });

  const medicinesQuery = db.medicine.findMany({
    where: q ? { OR: [{ name: { contains: q } }, { code: { contains: q } }] } : {},
    orderBy: { name: "asc" },
    take: 200,
    include: {
      batches: {
        where: { quantity: { gt: 0 } },
        orderBy: { expiryDate: "asc" },
      },
    },
  });

  const [medicines, allActiveMedicines] = q
    ? await Promise.all([medicinesQuery, fetchActiveMedicines()])
    : await medicinesQuery.then(async (list) =>
        [
          list,
          list.length < 200 ? list.filter((m) => m.isActive) : await fetchActiveMedicines(),
        ] as const,
      );

  const now = parseDateOnlyUtc(jakartaTodayStr());
  const soon = new Date(now.getTime() + 30 * 86400000);

  const availableCount = allActiveMedicines.filter((m) => {
    const usableBatchStock = m.batches
      .filter((b) => b.batchNumber !== "LEGACY-PERLU-VERIFIKASI" && b.expiryDate > now)
      .reduce((sum, b) => sum + b.quantity, 0);
    return Math.min(m.stock, usableBatchStock) > 0;
  }).length;

  const lowStockCount = allActiveMedicines.filter((m) => {
    const usableBatchStock = m.batches
      .filter((b) => b.batchNumber !== "LEGACY-PERLU-VERIFIKASI" && b.expiryDate > now)
      .reduce((sum, b) => sum + b.quantity, 0);
    return Math.min(m.stock, usableBatchStock) <= m.minimumStock;
  }).length;

  const expiringCount = allActiveMedicines
    .flatMap((m) => m.batches)
    .filter((b) => b.expiryDate <= soon && b.batchNumber !== "LEGACY-PERLU-VERIFIKASI").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daftar Obat & Stok"
        description="Pantau ketersediaan stok obat, tanggal kedaluwarsa terdekat, dan jenis sediaan."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline">
              <Link href="/staf/farmasi">
                <ArrowLeft aria-hidden="true" className="size-4" />
                Dashboard Farmasi
              </Link>
            </Button>
            <Button asChild>
              <Link href="/staf/farmasi/obat/kelola">
                <PackagePlus aria-hidden="true" className="size-4" />
                Tambah Obat / Batch
              </Link>
            </Button>
          </div>
        }
      />

      {p.error ? (
        <div
          role="alert"
          className="border-danger/30 bg-danger-soft text-danger-ink flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{ERRORS[p.error] ?? "Periksa data dan ulangi."}</span>
        </div>
      ) : null}

      {p.success ? (
        <div
          role="status"
          className="border-success/30 bg-success-soft text-success-ink flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium"
        >
          <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
          <span>Data obat dan stok berhasil disimpan.</span>
        </div>
      ) : null}

      {/* 3 Card Ringkasan di Atas: Obat Tersedia, Stok Menipis, Mau Kadaluarsa */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Obat Tersedia"
          value={availableCount}
          icon={Pill}
          hint="Obat aktif siap pakai (stok > 0)"
        />
        <StatCard
          label="Stok Menipis"
          value={lowStockCount}
          icon={AlertTriangle}
          hint="Stok mencapai atau di bawah minimum"
        />
        <StatCard
          label="Mau / Sudah Kadaluarsa"
          value={expiringCount}
          icon={CalendarClock}
          hint="Batch kedaluwarsa dalam 30 hari"
        />
      </div>

      {/* Pencarian Obat */}
      <form className="border-line bg-surface shadow-card flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center">
        <Input
          name="q"
          placeholder="Cari kode atau nama obat..."
          aria-label="Cari kode atau nama obat"
          defaultValue={q}
          className="sm:flex-1"
        />
        <div className="flex items-center gap-2">
          <Button type="submit" variant="outline">
            <Search aria-hidden="true" className="size-4" />
            Cari
          </Button>
          {q ? (
            <Button asChild variant="ghost">
              <Link href="/staf/farmasi/obat">Reset</Link>
            </Button>
          ) : null}
        </div>
      </form>

      {/* Grid Kotak-Kotak Obat Bersih */}
      {medicines.length === 0 ? (
        <EmptyState
          icon={Package}
          title="Obat tidak ditemukan"
          description={
            q
              ? `Tidak ada obat yang cocok dengan kata kunci "${q}".`
              : "Belum ada data obat. Klik tombol Tambah Obat / Batch di atas."
          }
          action={
            q ? (
              <Button asChild variant="outline">
                <Link href="/staf/farmasi/obat">Tampilkan Semua Obat</Link>
              </Button>
            ) : (
              <Button asChild>
                <Link href="/staf/farmasi/obat/kelola">Tambah Obat / Batch</Link>
              </Button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {medicines.map((m) => {
            const validBatches = m.batches.filter(
              (b) => b.batchNumber !== "LEGACY-PERLU-VERIFIKASI" && b.expiryDate > now,
            );
            const usableBatchStock = validBatches.reduce((sum, b) => sum + b.quantity, 0);
            const usableStock = Math.min(m.stock, usableBatchStock);
            const isOut = usableStock <= 0;
            const isLow = !isOut && usableStock <= m.minimumStock;

            const nearestBatch = validBatches[0] ?? m.batches[0];
            const expiryText = nearestBatch
              ? nearestBatch.batchNumber === "LEGACY-PERLU-VERIFIKASI"
                ? "Perlu verifikasi"
                : nearestBatch.expiryDate.toLocaleDateString("id-ID", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    timeZone: "UTC",
                  })
              : "-";

            const Icon = getDosageIcon(m.dosageForm);
            const imageUrl = getMedicineImageUrl(m.code, m.name, m.imageUrl);

            return (
              <article
                key={m.id}
                className="border-line bg-surface shadow-card hover:border-primary-300 flex flex-col overflow-hidden rounded-2xl border transition-all"
              >
                {/* Area Gambar / Visual Obat */}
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
                    {!m.isActive ? (
                      <StatusBadge variant="neutral">Nonaktif</StatusBadge>
                    ) : isOut ? (
                      <StatusBadge variant="danger">Habis</StatusBadge>
                    ) : isLow ? (
                      <StatusBadge variant="warning">Menipis</StatusBadge>
                    ) : (
                      <StatusBadge variant="success">Tersedia</StatusBadge>
                    )}
                  </div>

                  <span className="border-line bg-surface text-ink-muted absolute bottom-2.5 left-3 rounded-md border px-2 py-0.5 font-mono text-[10px]">
                    {m.code}
                  </span>
                </div>

                {/* Informasi Obat Ringkas */}
                <div className="flex flex-1 flex-col justify-between p-4 space-y-3">
                  <div>
                    <h3 className="text-ink-strong line-clamp-1 text-base font-bold" title={m.name}>
                      {m.name}
                    </h3>
                    <div className="text-ink-soft mt-2 space-y-1 text-xs">
                      <p className="flex items-center justify-between">
                        <span className="text-ink-muted">Stok :</span>
                        <span
                          className={
                            isOut
                              ? "text-danger-ink font-bold"
                              : isLow
                                ? "text-warning-ink font-bold"
                                : "text-ink-strong font-semibold"
                          }
                        >
                          {usableStock} {m.unit}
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
                      <p className="flex items-center justify-between">
                        <span className="text-ink-muted">Harga :</span>
                        <span className="text-primary-800 font-semibold">
                          Rp{Number(m.price).toLocaleString("id-ID")}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Aksi Cepat */}
                  <div className="border-line flex items-center justify-between gap-2 border-t pt-3">
                    <Button asChild variant="outline" size="sm" className="h-8 flex-1 text-xs">
                      <Link href={`/staf/farmasi/obat/kelola?edit=${m.id}&medicineId=${m.id}`}>
                        <Pencil aria-hidden="true" className="size-3" />
                        Kelola
                      </Link>
                    </Button>
                    <Button asChild variant="ghost" size="sm" className="h-8 px-2.5 text-xs">
                      <Link
                        href={`/staf/farmasi/obat/kartu-stok?medicineId=${m.id}`}
                        title="Kartu Stok"
                      >
                        <ClipboardList aria-hidden="true" className="size-3.5" />
                        <span className="sr-only sm:not-sr-only">Stok</span>
                      </Link>
                    </Button>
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
