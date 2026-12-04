import { apiRequireRole } from "@/lib/rbac";
import { db } from "@/lib/db";
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c] ?? c));
const money = (n: unknown) => `Rp${Number(n).toLocaleString("id-ID")}`;
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await apiRequireRole("PATIENT", "STAFF");
  if (auth.response) return auth.response;
  const user = auth.user;
  if (user.role === "STAFF" && user.staffType !== "CASHIER") return new Response("Akses ditolak", { status: 403 });
  const { id } = await params;
  const p = await db.payment.findFirst({ where: { id, ...(user.role === "PATIENT" ? { medicalRecord: { patient: { accountUserId: user.id, deletedAt: null } } } : {}) }, include: { items: true } });
  if (!p) return new Response("Kuitansi tidak ditemukan", { status: 404 });
  const html = `<!doctype html><html lang="id"><meta charset="utf-8"><title>Kuitansi</title><style>body{font:16px system-ui;max-width:720px;margin:40px auto;padding:20px}table{width:100%;border-collapse:collapse}td,th{padding:12px;border-bottom:1px solid #ccc;text-align:left}</style><h1>${esc(process.env.CLINIC_NAME || "Klinik Sehat")}</h1><p>${esc(process.env.CLINIC_ADDRESS || "")}</p><h2>Kuitansi pembayaran — LUNAS</h2><p>No: ${esc(p.id)}<br>Pasien: ${esc(p.patientName)}<br>Tanggal: ${esc(p.paidAt.toLocaleString("id-ID",{timeZone:"Asia/Jakarta"}))} WIB<br>Kasir: ${esc(p.cashierName)}<br>Metode: ${esc(p.method)}</p><table><thead><tr><th>Item</th><th>Jumlah</th><th>Harga satuan</th><th>Subtotal</th></tr></thead><tbody>${p.items.map(i=>`<tr><td>${esc(i.name)}</td><td>${i.quantity}</td><td>${money(i.unitPrice)}</td><td>${money(i.unitPrice.mul(i.quantity))}</td></tr>`).join("")}<tr><td>Jasa konsultasi</td><td>1</td><td>${money(p.serviceFee)}</td><td>${money(p.serviceFee)}</td></tr><tr><td>Biaya tindakan</td><td>1</td><td>${money(p.procedureFee)}</td><td>${money(p.procedureFee)}</td></tr></tbody></table><h2>Total: ${money(p.total)}</h2></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Disposition": new URL(_request.url).searchParams.get("print") === "1" ? "inline" : `attachment; filename="kuitansi-${p.id}.html"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox allow-modals" } });
}
