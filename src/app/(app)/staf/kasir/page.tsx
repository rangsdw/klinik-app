import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireStaffType } from "@/lib/rbac";
import { PageHeader } from "@/components/ui-kit/page-header";
import { PaymentForm } from "@/features/cashier/components/payment-form";
export const metadata: Metadata = { title: "Kasir" };
const rupiah = (n: unknown) => `Rp${Number(n).toLocaleString("id-ID")}`;
export default async function CashierPage({ searchParams }: { searchParams: Promise<{ error?: string; success?: string }> }) {
  await requireStaffType("CASHIER");
  const params = await searchParams;
  const records = await db.medicalRecord.findMany({ where: { appointment: { status: "COMPLETED" }, payment: null }, include: { patient: true, prescriptions: { include: { medicine: true } } }, orderBy: { createdAt: "desc" } });
  const paid = await db.payment.findMany({ orderBy: { paidAt: "desc" }, take: 100 });
  return <div className="space-y-6">
    <PageHeader title="Kasir & Billing" description="Catat pembayaran yang sudah diterima dan unduh kuitansi." />
    {params.error && (
      <p role="alert">
        {params.error === "price_changed"
          ? "Harga obat berubah saat halaman kasir terbuka. Total tagihan telah diperbarui, silakan periksa ulang lalu catat pembayaran."
          : "Pembayaran gagal. Periksa input, status farmasi, atau apakah tagihan sudah dibayar."}
      </p>
    )}
    {params.success && <p role="status">Pembayaran berhasil dicatat.</p>}
    <h2 className="text-lg font-bold">Tagihan belum dibayar ({records.length})</h2>
    {!records.length && <p>Belum ada tagihan.</p>}
    {records.map(r => <article key={r.id} className="border-line bg-surface rounded-2xl border p-5 space-y-3">
      <h3 className="font-bold">{r.patient.name} · {r.patient.medicalRecordNumber}</h3>
      {r.prescriptions.map(p => <p key={p.id}>{p.medicine.name} × {p.quantity} — {rupiah(Number(p.medicine.price) * p.quantity)}</p>)}
      <p>Subtotal obat: {rupiah(r.prescriptions.reduce((n,p) => n + Number(p.medicine.price)*p.quantity,0))}</p>
      {r.prescriptions.length > 0 && r.pharmacyStatus !== "DISPENSED" ? <p>Menunggu penyerahan obat oleh farmasi.</p> : <PaymentForm recordId={r.id} medicineTotal={r.prescriptions.reduce((n,p) => n + Number(p.medicine.price)*p.quantity,0)} />}
    </article>)}
    <h2 className="text-lg font-bold">Riwayat pembayaran (100 terakhir)</h2>
    {paid.map(p => <article key={p.id} className="border-line bg-surface rounded-xl border p-4 flex flex-wrap justify-between gap-2"><span>{p.patientName} · {rupiah(p.total)} · {p.paidAt.toLocaleString("id-ID", {timeZone:"Asia/Jakarta"})}</span><a className="underline" href={`/api/kuitansi/${p.id}`}>Unduh kuitansi</a><a className="underline" href={`/api/kuitansi/${p.id}?print=1`} target="_blank" rel="noopener noreferrer">Buka / cetak struk</a></article>)}
  </div>;
}
