import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Printer,
  ReceiptText,
  Search,
  Wallet,
} from "lucide-react";
import { db } from "@/lib/db";
import { addDaysToDateStr, jakartaTodayStr } from "@/lib/date";
import { requireStaffType } from "@/lib/rbac";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui-kit/empty-state";
import { NativeSelect } from "@/components/ui-kit/native-select";
import { PageHeader } from "@/components/ui-kit/page-header";
import { StatCard } from "@/components/ui-kit/stat-card";
import { StatusBadge, type StatusVariant } from "@/components/ui-kit/status-badge";
import { PaymentForm } from "@/features/cashier/components/payment-form";

export const metadata: Metadata = { title: "Kasir" };

const rupiah = (n: unknown) => `Rp${Number(n).toLocaleString("id-ID")}`;

const ERRORS: Record<string, string> = {
  price_changed:
    "Harga obat berubah saat halaman kasir terbuka. Total tagihan telah diperbarui, silakan periksa ulang lalu catat pembayaran.",
  invalid: "Input pembayaran tidak valid. Periksa nominal, metode pembayaran, dan kotak konfirmasi.",
  failed: "Pembayaran gagal dicatat. Periksa status penyerahan farmasi atau apakah tagihan sudah dilunasi.",
};

const METHOD_BADGE: Record<string, { label: string; variant: StatusVariant }> = {
  CASH: { label: "Tunai", variant: "success" },
  TRANSFER: { label: "Transfer", variant: "info" },
  QRIS: { label: "QRIS", variant: "info" },
};

function buildHistoryHref(nextHistory: "all" | "today", q: string, filter: string) {
  const sp = new URLSearchParams();
  if (q) sp.set("q", q);
  if (filter) sp.set("filter", filter);
  if (nextHistory === "today") sp.set("history", "today");
  const qs = sp.toString();
  return `/staf/kasir${qs ? `?${qs}` : ""}#riwayat-pembayaran`;
}

export default async function CashierPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filter?: string; history?: string; error?: string; success?: string }>;
}) {
  await requireStaffType("CASHIER");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const filter = params.filter === "ready" || params.filter === "waiting" ? params.filter : "";
  const historyFilter: "all" | "today" = params.history === "today" ? "today" : "all";

  const todayStr = jakartaTodayStr();
  const tomorrowStr = addDaysToDateStr(todayStr, 1);
  const startOfTodayWib = new Date(`${todayStr}T00:00:00.000+07:00`);
  const endOfTodayWib = new Date(`${tomorrowStr}T00:00:00.000+07:00`);

  const [unpaidRecords, allUnpaidSummary, paid, todayAgg, totalPaidCount] = await Promise.all([
    db.medicalRecord.findMany({
      where: {
        appointment: { status: "COMPLETED" },
        payment: null,
        ...(q
          ? {
              OR: [
                { patient: { name: { contains: q } } },
                { patient: { medicalRecordNumber: { contains: q } } },
              ],
            }
          : {}),
      },
      include: {
        patient: { select: { name: true, medicalRecordNumber: true } },
        doctor: { select: { name: true } },
        prescriptions: {
          include: {
            medicine: { select: { name: true, price: true, unit: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.medicalRecord.findMany({
      where: { appointment: { status: "COMPLETED" }, payment: null },
      select: {
        pharmacyStatus: true,
        _count: { select: { prescriptions: true } },
      },
    }),
    db.payment.findMany({
      where: {
        ...(q
          ? {
              OR: [
                { patientName: { contains: q } },
                { medicalRecord: { patient: { medicalRecordNumber: { contains: q } } } },
              ],
            }
          : {}),
        ...(historyFilter === "today"
          ? { paidAt: { gte: startOfTodayWib, lt: endOfTodayWib } }
          : {}),
      },
      orderBy: { paidAt: "desc" },
      take: 100,
    }),
    db.payment.aggregate({
      where: { paidAt: { gte: startOfTodayWib, lt: endOfTodayWib } },
      _count: { _all: true },
      _sum: { total: true },
    }),
    db.payment.count(),
  ]);

  let readyCount = 0;
  let waitingPharmacyCount = 0;
  for (const item of allUnpaidSummary) {
    const isWaitingPharmacy = item._count.prescriptions > 0 && item.pharmacyStatus !== "DISPENSED";
    if (isWaitingPharmacy) {
      waitingPharmacyCount += 1;
    } else {
      readyCount += 1;
    }
  }

  const todayPaidCount = todayAgg._count._all;
  const todayRevenue = Number(todayAgg._sum.total ?? 0);

  const visibleUnpaid = unpaidRecords.filter((r) => {
    const isWaitingPharmacy = r.prescriptions.length > 0 && r.pharmacyStatus !== "DISPENSED";
    if (filter === "ready") return !isWaitingPharmacy;
    if (filter === "waiting") return isWaitingPharmacy;
    return true;
  });

  return (
    <div className="space-y-8">
      <PageHeader
        title="Kasir dan Billing"
        description="Catat pembayaran pasien yang telah selesai diperiksa, cek rincian obat, dan terbitkan kuitansi digital."
      />

      {params.error ? (
        <div
          role="alert"
          className="border-danger/30 bg-danger-soft text-danger-ink flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{ERRORS[params.error] ?? ERRORS.failed}</span>
        </div>
      ) : null}

      {params.success ? (
        <div
          role="status"
          className="border-success/30 bg-success-soft text-success-ink flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium"
        >
          <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
          <span>Pembayaran berhasil dicatat dan kuitansi digital sudah tersedia.</span>
        </div>
      ) : null}

      {/* Ringkasan KPI Kasir */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Siap dibayar"
          value={readyCount}
          icon={ReceiptText}
          hint="Tagihan siap dicatat kasir"
        />
        <StatCard
          label="Menunggu farmasi"
          value={waitingPharmacyCount}
          icon={Clock}
          hint="Menunggu penyerahan obat"
        />
        <StatCard
          label="Lunas hari ini"
          value={todayPaidCount}
          icon={CheckCircle2}
          hint="Transaksi tercatat hari ini"
          action={
            <Button asChild variant="outline" size="sm" className="h-7 px-2.5 text-xs">
              <Link href={buildHistoryHref("today", q, filter)}>
                Lihat riwayat
                <ArrowDownRight aria-hidden="true" className="size-3.5" />
              </Link>
            </Button>
          }
        />
        <StatCard
          label="Pemasukan hari ini"
          value={rupiah(todayRevenue)}
          icon={Wallet}
          hint="Total nominal lunas hari ini"
        />
      </div>

      {/* Bar Pencarian & Filter */}
      <form className="border-line bg-surface shadow-card flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center">
        {historyFilter === "today" ? <input type="hidden" name="history" value="today" /> : null}
        <Input
          name="q"
          defaultValue={q}
          placeholder="Cari nama pasien atau nomor RM"
          aria-label="Cari pasien atau nomor rekam medis"
          className="sm:flex-1"
        />
        <div className="sm:w-52">
          <NativeSelect name="filter" defaultValue={filter} aria-label="Filter status tagihan">
            <option value="">Semua tagihan</option>
            <option value="ready">Siap dibayar</option>
            <option value="waiting">Menunggu farmasi</option>
          </NativeSelect>
        </div>
        <div className="flex items-center gap-2">
          <Button type="submit" variant="outline">
            <Search aria-hidden="true" className="size-4" />
            Cari
          </Button>
          {q || filter || historyFilter === "today" ? (
            <Button asChild variant="ghost">
              <Link href="/staf/kasir">Reset</Link>
            </Button>
          ) : null}
        </div>
      </form>

      {/* Bagian 1: Tagihan Belum Dibayar */}
      <section aria-labelledby="heading-tagihan" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="heading-tagihan" className="text-ink-strong text-lg font-bold">
            Tagihan belum dibayar ({visibleUnpaid.length})
          </h2>
          <p className="text-ink-muted text-xs">
            Pemeriksaan tanpa obat dapat langsung dibayar setelah dokter selesai
          </p>
        </div>

        {visibleUnpaid.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title="Belum ada tagihan"
            description={
              q || filter
                ? "Tidak ada tagihan yang cocok dengan pencarian atau filter saat ini."
                : "Tagihan baru otomatis muncul setelah dokter menyelesaikan pemeriksaan pasien."
            }
            action={
              q || filter ? (
                <Button asChild variant="outline">
                  <Link href="/staf/kasir">Tampilkan Semua Tagihan</Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-4">
            {visibleUnpaid.map((r) => {
              const medicineTotal = r.prescriptions.reduce(
                (sum, p) => sum + Number(p.medicine.price) * p.quantity,
                0,
              );
              const waitingPharmacy =
                r.prescriptions.length > 0 && r.pharmacyStatus !== "DISPENSED";

              return (
                <article
                  key={r.id}
                  className="border-line bg-surface shadow-card overflow-hidden rounded-2xl border"
                >
                  <div className="border-line flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
                    <div className="min-w-0 space-y-1">
                      <h3 className="text-ink-strong text-base font-bold">{r.patient.name}</h3>
                      <p className="text-ink-muted text-sm">
                        <span className="font-mono">{r.patient.medicalRecordNumber}</span>,{" "}
                        {r.doctor.name},{" "}
                        {r.createdAt.toLocaleString("id-ID", {
                          timeZone: "Asia/Jakarta",
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}{" "}
                        WIB
                      </p>
                    </div>
                    {waitingPharmacy ? (
                      <StatusBadge variant="warning" icon={Clock}>
                        Menunggu farmasi
                      </StatusBadge>
                    ) : (
                      <StatusBadge variant="success" icon={CheckCircle2}>
                        Siap dibayar
                      </StatusBadge>
                    )}
                  </div>

                  {r.prescriptions.length > 0 ? (
                    <div className="border-line overflow-x-auto border-b">
                      <table className="w-full text-left text-sm">
                        <thead className="border-line bg-paper text-ink-soft border-b text-xs font-medium">
                          <tr>
                            <th className="px-5 py-2.5 whitespace-nowrap">Obat</th>
                            <th className="px-4 py-2.5 whitespace-nowrap">Jumlah</th>
                            <th className="px-4 py-2.5 whitespace-nowrap">Harga satuan</th>
                            <th className="px-5 py-2.5 text-right whitespace-nowrap">Subtotal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-line divide-y">
                          {r.prescriptions.map((p) => {
                            const lineSubtotal = Number(p.medicine.price) * p.quantity;
                            return (
                              <tr key={p.id}>
                                <td className="text-ink-strong px-5 py-2.5 font-medium">
                                  {p.medicine.name}
                                </td>
                                <td className="tabular text-ink px-4 py-2.5 whitespace-nowrap">
                                  {p.quantity} {p.medicine.unit}
                                </td>
                                <td className="tabular text-ink px-4 py-2.5 whitespace-nowrap">
                                  {rupiah(p.medicine.price)}
                                </td>
                                <td className="tabular text-ink-strong px-5 py-2.5 text-right font-medium whitespace-nowrap">
                                  {rupiah(lineSubtotal)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="border-line bg-paper/60 border-t">
                            <th
                              colSpan={3}
                              className="text-ink-soft px-5 py-2.5 text-left text-xs font-semibold"
                            >
                              Subtotal obat
                            </th>
                            <td className="tabular text-ink-strong px-5 py-2.5 text-right text-sm font-bold whitespace-nowrap">
                              {rupiah(medicineTotal)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  ) : (
                    <div className="border-line bg-paper/50 text-ink-soft border-b px-5 py-3 text-sm">
                      Kunjungan tanpa resep obat. Hanya jasa konsultasi dan tindakan medis yang
                      ditagihkan.
                    </div>
                  )}

                  <div className="px-5 py-4">
                    {waitingPharmacy ? (
                      <div className="border-warning/30 bg-warning-soft text-warning-ink flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium">
                        <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                        <span>
                          Menunggu penyerahan obat oleh staf farmasi sebelum pembayaran dapat
                          dicatat.
                        </span>
                      </div>
                    ) : (
                      <PaymentForm recordId={r.id} medicineTotal={medicineTotal} />
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Bagian 2: Riwayat Pembayaran */}
      <section
        id="riwayat-pembayaran"
        aria-labelledby="heading-riwayat-pembayaran"
        className="scroll-mt-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="heading-riwayat-pembayaran" className="text-ink-strong text-lg font-bold">
              Riwayat pembayaran ({paid.length})
            </h2>
            <p className="text-ink-muted text-xs">
              {historyFilter === "today"
                ? "Menampilkan transaksi lunas hari ini"
                : "Menampilkan maksimal 100 transaksi terbaru"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter riwayat pembayaran">
            <Button
              asChild
              size="sm"
              variant={historyFilter === "today" ? "default" : "outline"}
            >
              <Link href={buildHistoryHref("today", q, filter)}>
                Lunas hari ini ({todayPaidCount})
              </Link>
            </Button>
            <Button
              asChild
              size="sm"
              variant={historyFilter === "all" ? "default" : "outline"}
            >
              <Link href={buildHistoryHref("all", q, filter)}>
                Semua riwayat ({totalPaidCount})
              </Link>
            </Button>
          </div>
        </div>

        {paid.length === 0 ? (
          <EmptyState
            icon={CreditCard}
            title={
              historyFilter === "today" && !q
                ? "Belum ada pembayaran lunas hari ini"
                : "Belum ada riwayat pembayaran"
            }
            description={
              historyFilter === "today" || q
                ? "Tidak ada transaksi pembayaran yang cocok dengan filter atau pencarian saat ini."
                : "Transaksi yang sudah dicatat akan muncul di sini beserta tombol unduh dan cetak struk."
            }
            action={
              historyFilter === "today" || q ? (
                <Button asChild variant="outline">
                  <Link href={buildHistoryHref("all", "", filter)}>Tampilkan Semua Riwayat</Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="border-line bg-surface shadow-card overflow-hidden rounded-2xl border">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-line bg-paper text-ink-soft border-b text-xs font-medium">
                  <tr>
                    <th className="px-5 py-3 whitespace-nowrap">Pasien</th>
                    <th className="px-4 py-3 whitespace-nowrap">Waktu bayar</th>
                    <th className="px-4 py-3 whitespace-nowrap">Metode</th>
                    <th className="px-4 py-3 whitespace-nowrap">Kasir</th>
                    <th className="px-4 py-3 text-right whitespace-nowrap">Total</th>
                    <th className="px-5 py-3 text-right whitespace-nowrap">Kuitansi</th>
                  </tr>
                </thead>
                <tbody className="divide-line divide-y">
                  {paid.map((p) => {
                    const methodBadge = METHOD_BADGE[p.method] ?? {
                      label: p.method,
                      variant: "neutral" as StatusVariant,
                    };

                    return (
                      <tr key={p.id}>
                        <td className="text-ink-strong px-5 py-3 font-medium">{p.patientName}</td>
                        <td className="tabular text-ink-soft px-4 py-3 whitespace-nowrap">
                          {p.paidAt.toLocaleString("id-ID", {
                            timeZone: "Asia/Jakarta",
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}{" "}
                          WIB
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <StatusBadge variant={methodBadge.variant}>
                            {methodBadge.label}
                          </StatusBadge>
                        </td>
                        <td className="text-ink px-4 py-3 whitespace-nowrap">{p.cashierName}</td>
                        <td className="tabular text-ink-strong px-4 py-3 text-right font-semibold whitespace-nowrap">
                          {rupiah(p.total)}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-2">
                            <Button asChild variant="outline" size="sm">
                              <a href={`/api/kuitansi/${p.id}`}>
                                <Download aria-hidden="true" className="size-3.5" />
                                Unduh
                              </a>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                              <a
                                href={`/api/kuitansi/${p.id}?print=1`}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <Printer aria-hidden="true" className="size-3.5" />
                                Cetak
                              </a>
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
