import { apiRequireRole } from "@/lib/rbac";
import { db } from "@/lib/db";

const esc = (s: unknown) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

const money = (n: unknown) => `Rp${Number(n).toLocaleString("id-ID")}`;

const METHOD_LABEL: Record<string, string> = {
  CASH: "Tunai",
  TRANSFER: "Transfer",
  QRIS: "QRIS",
};

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await apiRequireRole("PATIENT", "STAFF");
  if (auth.response) return auth.response;
  const user = auth.user;
  if (user.role === "STAFF" && user.staffType !== "CASHIER") {
    return new Response("Akses ditolak", { status: 403 });
  }

  const { id } = await params;
  const p = await db.payment.findFirst({
    where: {
      id,
      ...(user.role === "PATIENT"
        ? { medicalRecord: { patient: { accountUserId: user.id, deletedAt: null } } }
        : {}),
    },
    include: { items: true },
  });
  if (!p) return new Response("Kuitansi tidak ditemukan", { status: 404 });

  const isPrint = new URL(_request.url).searchParams.get("print") === "1";
  const clinicName = esc(process.env.CLINIC_NAME || "Klinik Sehat");
  const clinicAddress = esc(process.env.CLINIC_ADDRESS || "");
  const methodLabel = esc(METHOD_LABEL[p.method] ?? p.method);
  const paidDate = esc(
    p.paidAt.toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
  );

  const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>Kuitansi ${esc(p.id)}</title>
<style>
  *{box-sizing:border-box}
  body{font:15px/1.5 system-ui,-apple-system,sans-serif;color:#0f172a;background:#f8fafc;margin:0;padding:24px}
  .sheet{max-width:720px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:32px}
  .hint{max-width:720px;margin:0 auto 14px;background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;padding:10px 14px;border-radius:10px;font-size:13px}
  .head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;border-bottom:1px solid #e2e8f0;padding-bottom:16px;margin-bottom:20px}
  h1{margin:0;font-size:22px}
  .addr{margin:4px 0 0;color:#475569;font-size:13px}
  .badge{display:inline-block;background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700}
  .meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 20px;margin-bottom:22px;font-size:14px}
  .meta dt{color:#64748b;font-size:12px;margin:0}
  .meta dd{margin:2px 0 0;font-weight:600}
  table{width:100%;border-collapse:collapse}
  th,td{padding:11px 10px;border-bottom:1px solid #e2e8f0;text-align:left}
  th{background:#f8fafc;color:#475569;font-size:12px;font-weight:600}
  .num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
  .total-row{display:flex;justify-content:space-between;align-items:baseline;margin-top:20px;padding-top:16px;border-top:2px solid #0f172a}
  .total-label{font-size:15px;color:#475569;font-weight:600}
  .total-val{font-size:24px;font-weight:700;font-variant-numeric:tabular-nums}
  .foot{margin-top:24px;color:#64748b;font-size:12px}
  @media print{.hint{display:none}body{background:#fff;padding:0}.sheet{border:0;border-radius:0;padding:0}}
</style>
</head>
<body>
${isPrint ? `<div class="hint">Tekan Ctrl+P (atau Command+P) untuk mencetak atau menyimpan struk sebagai PDF.</div>` : ""}
<main class="sheet">
  <div class="head">
    <div>
      <h1>${clinicName}</h1>
      ${clinicAddress ? `<p class="addr">${clinicAddress}</p>` : ""}
    </div>
    <span class="badge">LUNAS</span>
  </div>
  <dl class="meta">
    <div><dt>Nomor Kuitansi</dt><dd>${esc(p.id)}</dd></div>
    <div><dt>Tanggal Pembayaran</dt><dd>${paidDate} WIB</dd></div>
    <div><dt>Nama Pasien</dt><dd>${esc(p.patientName)}</dd></div>
    <div><dt>Metode Pembayaran</dt><dd>${methodLabel}</dd></div>
    <div><dt>Petugas Kasir</dt><dd>${esc(p.cashierName)}</dd></div>
  </dl>
  <table>
    <thead>
      <tr>
        <th>Rincian</th>
        <th class="num">Jumlah</th>
        <th class="num">Harga satuan</th>
        <th class="num">Subtotal</th>
      </tr>
    </thead>
    <tbody>
      ${p.items
        .map(
          (i) =>
            `<tr><td>${esc(i.name)}</td><td class="num">${i.quantity}</td><td class="num">${money(i.unitPrice)}</td><td class="num">${money(i.unitPrice.mul(i.quantity))}</td></tr>`,
        )
        .join("")}
      <tr><td>Jasa konsultasi</td><td class="num">1</td><td class="num">${money(p.serviceFee)}</td><td class="num">${money(p.serviceFee)}</td></tr>
      <tr><td>Biaya tindakan</td><td class="num">1</td><td class="num">${money(p.procedureFee)}</td><td class="num">${money(p.procedureFee)}</td></tr>
    </tbody>
  </table>
  <div class="total-row">
    <span class="total-label">Total Pembayaran</span>
    <span class="total-val">${money(p.total)}</span>
  </div>
  <p class="foot">Kuitansi digital resmi diterbitkan oleh ${clinicName}.</p>
</main>
</body>
</html>`;

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": isPrint ? "inline" : `attachment; filename="kuitansi-${p.id}.html"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox allow-modals",
    },
  });
}
