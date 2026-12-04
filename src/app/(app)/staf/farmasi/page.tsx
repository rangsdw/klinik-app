import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FlaskConical,
  History,
  Package,
  PackageCheck,
  PackagePlus,
  Pill,
  Search,
  TriangleAlert,
} from "lucide-react";
import { db } from "@/lib/db";
import { jakartaTodayStr, parseDateOnlyUtc } from "@/lib/date";
import { requireStaffType } from "@/lib/rbac";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui-kit/empty-state";
import { NativeSelect } from "@/components/ui-kit/native-select";
import { PageHeader } from "@/components/ui-kit/page-header";
import { StatusBadge, type StatusVariant } from "@/components/ui-kit/status-badge";
import { DispenseActionButton } from "@/features/pharmacy/dispense-button";
import { PrescriptionLabels } from "@/features/pharmacy/label";

export const metadata: Metadata = { title: "Farmasi" };

const STATUSES = ["WAITING", "PROCESSING", "READY", "DISPENSED"] as const;
type PharmacyStatusKey = (typeof STATUSES)[number];

const STATUS_LABEL: Record<PharmacyStatusKey, string> = {
  WAITING: "Menunggu",
  PROCESSING: "Diproses",
  READY: "Siap diserahkan",
  DISPENSED: "Selesai",
};

const STATUS_VARIANT: Record<PharmacyStatusKey, StatusVariant> = {
  WAITING: "warning",
  PROCESSING: "info",
  READY: "info",
  DISPENSED: "success",
};

const STATUS_ICON: Record<PharmacyStatusKey, typeof Clock> = {
  WAITING: Clock,
  PROCESSING: FlaskConical,
  READY: PackageCheck,
  DISPENSED: CheckCircle2,
};

const ERRORS: Record<string, string> = {
  legacy: "Stok lama belum memiliki data kedaluwarsa valid. Verifikasi batch fisik sebelum penyerahan.",
  verification: "Konfirmasi pemeriksaan obat dan identitas pasien terlebih dahulu.",
  stock: "Stok tidak cukup atau obat tidak aktif. Penyerahan dibatalkan.",
  state: "Status resep sudah berubah. Muat ulang halaman.",
  quantity: "Jumlah obat tidak valid.",
  invalid: "Permintaan tidak valid.",
  retry: "Gagal menyimpan. Coba lagi.",
};

export default async function PharmacyPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; error?: string; success?: string }>;
}) {
  await requireStaffType("PHARMACY");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";
  const status = STATUSES.find((s) => s === params.status);
  const today = parseDateOnlyUtc(jakartaTodayStr());

  const [counts, records, activeMedicines] = await Promise.all([
    db.medicalRecord.groupBy({
      by: ["pharmacyStatus"],
      where: { prescriptions: { some: {} }, appointment: { status: "COMPLETED" } },
      _count: { _all: true },
    }),
    db.medicalRecord.findMany({
      where: {
        prescriptions: { some: {} },
        appointment: { status: "COMPLETED" },
        ...(status
          ? { pharmacyStatus: status }
          : { pharmacyStatus: { in: ["WAITING", "PROCESSING", "READY"] } }),
        ...(q
          ? {
              OR: [
                { patient: { name: { contains: q } } },
                { patient: { medicalRecordNumber: { contains: q } } },
              ],
            }
          : {}),
      },
      orderBy:
        status === "DISPENSED"
          ? { pharmacyDispensedAt: "desc" }
          : { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        createdAt: true,
        pharmacyStatus: true,
        pharmacyDispensedAt: true,
        patient: { select: { name: true, medicalRecordNumber: true, allergies: true } },
        doctor: { select: { name: true } },
        prescriptions: {
          select: {
            id: true,
            quantity: true,
            dosageInstructions: true,
            notes: true,
            medicine: { select: { name: true, stock: true, unit: true, isActive: true } },
          },
        },
      },
    }),
    db.medicine.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        unit: true,
        stock: true,
        minimumStock: true,
        batches: {
          where: {
            quantity: { gt: 0 },
            batchNumber: { not: "LEGACY-PERLU-VERIFIKASI" },
            expiryDate: { gt: today },
          },
          select: { quantity: true },
        },
      },
    }),
  ]);

  const lowStockMedicines = activeMedicines
    .map((m) => {
      const usableBatch = m.batches.reduce((sum, b) => sum + b.quantity, 0);
      const usableStock = Math.min(m.stock, usableBatch);
      return { ...m, usableStock };
    })
    .filter((m) => m.usableStock <= m.minimumStock);

  const waitingCount = counts.find((c) => c.pharmacyStatus === "WAITING")?._count._all ?? 0;
  const readyCount = counts.find((c) => c.pharmacyStatus === "READY")?._count._all ?? 0;
  const dispensedCount = counts.find((c) => c.pharmacyStatus === "DISPENSED")?._count._all ?? 0;
  const isHistoryView = status === "DISPENSED";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard Farmasi"
        description="Pantau stok obat menipis dan kelola antrean e-resep dari dokter."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline">
              <Link href="/staf/farmasi/obat">
                <Package aria-hidden="true" className="size-4" />
                List Obat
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

      {params.error ? (
        <div
          role="alert"
          className="border-danger/30 bg-danger-soft text-danger-ink flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{ERRORS[params.error] ?? "Terjadi kesalahan."}</span>
        </div>
      ) : null}

      {params.success ? (
        <div
          role="status"
          className="border-success/30 bg-success-soft text-success-ink flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium"
        >
          <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
          <span>Status resep berhasil diperbarui.</span>
        </div>
      ) : null}

      {/* 3 Ringkasan Card di Atas */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Link
          href={status === "WAITING" ? "/staf/farmasi" : "?status=WAITING"}
          className={
            status === "WAITING"
              ? "border-primary-700 bg-primary-50/60 ring-primary-700 shadow-card flex flex-col gap-2.5 rounded-xl border p-5 ring-1 transition-colors"
              : "border-line bg-surface hover:border-primary-300 shadow-card flex flex-col gap-2.5 rounded-xl border p-5 transition-colors"
          }
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-ink-soft text-sm font-medium">Antrean E-Resep</p>
            <Clock aria-hidden="true" className="text-warning-ink size-5 shrink-0" />
          </div>
          <p className="tabular text-ink-strong text-3xl font-bold">{waitingCount}</p>
          <p className="text-ink-muted text-xs">
            {status === "WAITING" ? "Filter aktif (klik untuk reset)" : "E-resep baru dari dokter"}
          </p>
        </Link>

        <Link
          href={status === "READY" ? "/staf/farmasi" : "?status=READY"}
          className={
            status === "READY"
              ? "border-primary-700 bg-primary-50/60 ring-primary-700 shadow-card flex flex-col gap-2.5 rounded-xl border p-5 ring-1 transition-colors"
              : "border-line bg-surface hover:border-primary-300 shadow-card flex flex-col gap-2.5 rounded-xl border p-5 transition-colors"
          }
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-ink-soft text-sm font-medium">Siap Diserahkan</p>
            <PackageCheck aria-hidden="true" className="text-primary-700 size-5 shrink-0" />
          </div>
          <p className="tabular text-ink-strong text-3xl font-bold">{readyCount}</p>
          <p className="text-ink-muted text-xs">
            {status === "READY" ? "Filter aktif (klik untuk reset)" : "Siap diverifikasi ke pasien"}
          </p>
        </Link>

        <Link
          href="/staf/farmasi/obat"
          className="border-line bg-surface hover:border-primary-300 shadow-card flex flex-col gap-2.5 rounded-xl border p-5 transition-colors"
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-ink-soft text-sm font-medium">Stok Menipis</p>
            <AlertTriangle aria-hidden="true" className="text-danger-ink size-5 shrink-0" />
          </div>
          <p className="tabular text-ink-strong text-3xl font-bold">{lowStockMedicines.length}</p>
          <p className="text-ink-muted text-xs">Obat di bawah / sama dengan stok minimum</p>
        </Link>
      </div>

      {/* Layout 2 Kolom Kiri & Kanan (Sejajar) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* KIRI: Card List Stok yang Menipis */}
        <Card className="border-line bg-surface shadow-card flex h-full flex-col lg:col-span-5">
          <CardHeader className="border-line flex flex-row items-center justify-between gap-2 border-b pb-3.5">
            <CardTitle className="text-ink-strong flex items-center gap-2 text-base font-bold">
              <AlertTriangle aria-hidden="true" className="text-warning-ink size-4 shrink-0" />
              <span>Stok Obat Menipis</span>
            </CardTitle>
            <Link
              href="/staf/farmasi/obat"
              className="text-primary-700 hover:underline text-xs font-medium"
            >
              Lihat Semua →
            </Link>
          </CardHeader>

          <CardContent className="flex flex-1 flex-col p-4">
            {lowStockMedicines.length === 0 ? (
              <div className="border-line bg-paper/40 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed py-10 text-center">
                <CheckCircle2 className="text-success-ink mx-auto mb-2 size-8" />
                <p className="text-ink-strong text-sm font-semibold">Semua Stok Aman</p>
                <p className="text-ink-muted mt-1 text-xs">
                  Tidak ada obat aktif di bawah batas minimum.
                </p>
              </div>
            ) : (
              <div className="divide-line divide-y max-h-[620px] overflow-y-auto pr-1">
                {lowStockMedicines.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-ink-strong truncate text-sm font-semibold">{m.name}</p>
                        <span className="border-line bg-paper text-ink-muted rounded border px-1.5 py-0.5 font-mono text-[10px]">
                          {m.code}
                        </span>
                      </div>
                      <p className="text-xs text-ink-soft">
                        Stok :{" "}
                        <span
                          className={
                            m.usableStock === 0
                              ? "text-danger-ink font-bold"
                              : "text-warning-ink font-bold"
                          }
                        >
                          {m.usableStock} {m.unit}
                        </span>
                      </p>
                    </div>

                    <Button asChild variant="outline" size="sm" className="h-8 shrink-0 text-xs">
                      <Link href={`/staf/farmasi/obat/kelola?medicineId=${m.id}`}>
                        + Batch
                      </Link>
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* KANAN: Card List E-Resep dari Dokter */}
        <Card className="border-line bg-surface shadow-card flex h-full flex-col lg:col-span-7">
          <CardHeader className="border-line space-y-3 border-b pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-ink-strong flex items-center gap-2 text-base font-bold">
                <Pill aria-hidden="true" className="text-primary-700 size-4 shrink-0" />
                <span>{isHistoryView ? "Histori E-Resep Selesai" : "E-Resep dari Dokter"}</span>
              </CardTitle>

              <div className="flex items-center gap-2">
                <Button
                  asChild
                  size="sm"
                  variant={!isHistoryView ? "default" : "outline"}
                  className="h-8 text-xs"
                >
                  <Link href="/staf/farmasi">Antrean Aktif</Link>
                </Button>
                <Button
                  asChild
                  size="sm"
                  variant={isHistoryView ? "default" : "outline"}
                  className="h-8 gap-1.5 text-xs"
                >
                  <Link href="/staf/farmasi?status=DISPENSED">
                    <History aria-hidden="true" className="size-3.5" />
                    <span>Histori E-Resep ({dispensedCount})</span>
                  </Link>
                </Button>
              </div>
            </div>

            <form className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <Input
                name="q"
                defaultValue={q}
                placeholder="Cari nama pasien atau No. RM..."
                aria-label="Cari pasien"
                className="sm:flex-1 h-9 text-sm"
              />
              <div className="sm:w-44">
                <NativeSelect name="status" defaultValue={status ?? ""} aria-label="Status resep">
                  <option value="">Semua status</option>
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="flex items-center gap-1.5">
                <Button type="submit" variant="outline" size="sm" className="h-9">
                  <Search aria-hidden="true" className="size-3.5" />
                  Cari
                </Button>
                {q || status ? (
                  <Button asChild variant="ghost" size="sm" className="h-9">
                    <Link href="/staf/farmasi">Reset</Link>
                  </Button>
                ) : null}
              </div>
            </form>
          </CardHeader>

          <CardContent className="flex-1 p-4">
            {records.length === 0 ? (
              <EmptyState
                icon={Pill}
                title="Belum ada e-resep yang sesuai"
                description="Resep akan muncul setelah dokter menyelesaikan pemeriksaan dan menyimpan resep."
                action={
                  q || status ? (
                    <Button asChild variant="outline">
                      <Link href="/staf/farmasi">Tampilkan Semua Resep</Link>
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="space-y-4">
                {records.map((r) => {
                  const StatusIcon = STATUS_ICON[r.pharmacyStatus];
                  const labelItems = r.prescriptions.map((i) => ({
                    id: i.id,
                    name: i.medicine.name,
                    quantity: i.quantity,
                    unit: i.medicine.unit,
                    instructions: i.dosageInstructions,
                    notes: i.notes,
                  }));

                  return (
                    <article
                      key={r.id}
                      className="border-line bg-surface overflow-hidden rounded-xl border"
                    >
                      <div className="border-line flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3">
                        <div className="min-w-0 space-y-0.5">
                          <h3 className="text-ink-strong text-sm font-bold">{r.patient.name}</h3>
                          <p className="text-ink-muted text-xs">
                            <span className="font-mono">{r.patient.medicalRecordNumber}</span> ·{" "}
                            {r.doctor.name} ·{" "}
                            {r.createdAt.toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" })}
                          </p>
                        </div>
                        <StatusBadge variant={STATUS_VARIANT[r.pharmacyStatus]} icon={StatusIcon}>
                          {STATUS_LABEL[r.pharmacyStatus]}
                        </StatusBadge>
                      </div>

                      {r.patient.allergies ? (
                        <div className="border-warning/30 bg-warning-soft text-warning-ink flex items-start gap-2 border-b px-4 py-2.5 text-xs">
                          <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                          <span>
                            <span className="font-semibold">Alergi tercatat:</span>{" "}
                            {r.patient.allergies}. Verifikasi sebelum penyerahan.
                          </span>
                        </div>
                      ) : null}

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-line bg-paper text-ink-soft border-b font-medium">
                            <tr>
                              <th className="px-4 py-2 whitespace-nowrap">Obat</th>
                              <th className="px-3 py-2 whitespace-nowrap">Jumlah</th>
                              <th className="px-3 py-2 whitespace-nowrap">Aturan pakai</th>
                              <th className="px-4 py-2 whitespace-nowrap">Stok</th>
                            </tr>
                          </thead>
                          <tbody className="divide-line divide-y">
                            {r.prescriptions.map((i) => {
                              const isOut = !i.medicine.isActive || i.medicine.stock < i.quantity;
                              return (
                                <tr key={i.id}>
                                  <td className="text-ink-strong px-4 py-2.5 font-medium">
                                    {i.medicine.name}
                                  </td>
                                  <td className="tabular text-ink px-3 py-2.5 whitespace-nowrap">
                                    {i.quantity} {i.medicine.unit}
                                  </td>
                                  <td className="text-ink px-3 py-2.5">
                                    <p>{i.dosageInstructions}</p>
                                    {i.notes ? (
                                      <p className="text-ink-muted mt-0.5 text-[11px]">{i.notes}</p>
                                    ) : null}
                                  </td>
                                  <td className="tabular px-4 py-2.5 whitespace-nowrap">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        className={isOut ? "text-danger-ink font-semibold" : "text-ink"}
                                      >
                                        {i.medicine.stock}
                                      </span>
                                      {!i.medicine.isActive ? (
                                        <StatusBadge variant="neutral">Nonaktif</StatusBadge>
                                      ) : i.medicine.stock < i.quantity ? (
                                        <StatusBadge variant="danger" icon={AlertTriangle}>
                                          Kurang
                                        </StatusBadge>
                                      ) : null}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <div className="border-line bg-paper flex flex-wrap items-center justify-between gap-2.5 border-t px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2.5">
                          {r.pharmacyStatus === "DISPENSED" ? (
                            <PrescriptionLabels
                              patient={r.patient.name}
                              doctor={r.doctor.name}
                              recordId={r.id}
                              items={labelItems}
                            />
                          ) : null}

                          {r.pharmacyDispensedAt ? (
                            <p className="tabular text-ink-muted text-[11px]">
                              Diserahkan:{" "}
                              {r.pharmacyDispensedAt.toLocaleString("id-ID", {
                                timeZone: "Asia/Jakarta",
                              })}
                            </p>
                          ) : null}
                        </div>

                        {r.pharmacyStatus !== "DISPENSED" ? (
                          <DispenseActionButton
                            recordId={r.id}
                            patient={r.patient.name}
                            doctor={r.doctor.name}
                            items={labelItems}
                          />
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
