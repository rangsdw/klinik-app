import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Package,
  PackagePlus,
} from "lucide-react";
import { db } from "@/lib/db";
import { jakartaTodayStr, parseDateOnlyUtc } from "@/lib/date";
import { requireStaffType } from "@/lib/rbac";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui-kit/native-select";
import { PageHeader } from "@/components/ui-kit/page-header";
import { StatusBadge } from "@/components/ui-kit/status-badge";
import { SubmitButton } from "@/components/ui-kit/submit-button";
import {
  receiveStock,
  saveMedicine,
  setMedicineActive,
  verifyLegacyBatch,
  writeOffExpiredBatch,
} from "@/features/pharmacy/inventory-actions";
import { MedicineImageInput } from "@/features/pharmacy/medicine-image-input";
import { getMedicineImageUrl } from "@/features/pharmacy/medicine-image";

export const metadata: Metadata = { title: "Kelola Obat & Batch" };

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

const MONTH_INITIALS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

function generateBatchNumber(dateStr: string) {
  const [year, month, day] = dateStr.split("-");
  const monthIdx = Math.max(0, Math.min(11, parseInt(month, 10) - 1));
  const monthInitial = MONTH_INITIALS[monthIdx] ?? "X";
  const shortYear = year.slice(-2);
  return `${monthInitial}${shortYear}${day}${month}`;
}

export default async function ManageMedicinePage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string; medicineId?: string; error?: string }>;
}) {
  await requireStaffType("PHARMACY");
  const p = await searchParams;
  const selectedMedicineId = p.medicineId || p.edit || "";

  const [allActiveMedicines, edit] = await Promise.all([
    db.medicine.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
      },
    }),
    selectedMedicineId
      ? db.medicine.findUnique({
          where: { id: selectedMedicineId },
          include: {
            batches: {
              where: { quantity: { gt: 0 } },
              orderBy: { expiryDate: "asc" },
            },
          },
        })
      : Promise.resolve(null),
  ]);

  const todayStr = jakartaTodayStr();
  const now = parseDateOnlyUtc(todayStr);
  const soon = new Date(now.getTime() + 30 * 86400000);
  const editMode = p.edit ? edit : null;
  const autoBatchNumber = generateBatchNumber(todayStr);

  return (
    <div className="space-y-6">
      <PageHeader
        title={editMode ? `Kelola Obat: ${editMode.name}` : "Tambah Obat & Batch Baru"}
        description="Tambahkan master obat baru, catat stok batch masuk, atau kelola batch kedaluwarsa."
        actions={
          <Button asChild variant="outline">
            <Link href="/staf/farmasi/obat">
              <ArrowLeft aria-hidden="true" className="size-4" />
              Kembali ke Daftar Obat
            </Link>
          </Button>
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

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Form Tambah / Edit Master Obat */}
        <Card
          className={
            editMode
              ? "border-primary-700 bg-surface shadow-card ring-primary-700/20 flex flex-col border ring-1"
              : "border-line bg-surface shadow-card flex flex-col border"
          }
        >
          <CardHeader className="border-line flex flex-row items-center justify-between gap-3 border-b">
            <CardTitle className="text-ink-strong flex items-center gap-2 text-base font-semibold">
              <Package aria-hidden="true" className="text-primary-700 size-5" />
              {editMode ? "Edit Master Obat" : "Tambah Master Obat"}
            </CardTitle>
            {editMode ? <StatusBadge variant="info">Mode edit</StatusBadge> : null}
          </CardHeader>
          <CardContent className="flex flex-1 flex-col p-5">
            <form
              key={editMode?.id ?? "new"}
              action={saveMedicine}
              className="flex flex-1 flex-col justify-between gap-4"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <input type="hidden" name="id" value={editMode?.id ?? ""} />

              <div className="space-y-1.5">
                <Label htmlFor="med-code">Kode obat</Label>
                <Input
                  id="med-code"
                  required
                  name="code"
                  defaultValue={editMode?.code ?? ""}
                  placeholder="Contoh: MED-006"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="med-name">Nama obat</Label>
                <Input
                  id="med-name"
                  required
                  name="name"
                  defaultValue={editMode?.name ?? ""}
                  placeholder="Contoh: Paracetamol 500mg"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="med-category">Kategori</Label>
                <Input
                  id="med-category"
                  name="category"
                  defaultValue={editMode?.category ?? ""}
                  placeholder="Opsional (mis. Analgesik)"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="med-drug-class">Golongan obat</Label>
                <NativeSelect id="med-drug-class" name="drugClass" defaultValue={editMode?.drugClass ?? ""}>
                  <option value="">Belum diklasifikasikan</option>
                  <option value="OTC">Obat Bebas</option>
                  <option value="LIMITED_OTC">Obat Bebas Terbatas</option>
                  <option value="PRESCRIPTION">Obat Keras</option>
                </NativeSelect>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="med-form">Bentuk sediaan</Label>
                <Input
                  id="med-form"
                  required
                  name="dosageForm"
                  defaultValue={editMode?.dosageForm ?? ""}
                  placeholder="Tablet, Kapsul, Sirup"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="med-unit">Satuan</Label>
                <Input
                  id="med-unit"
                  required
                  name="unit"
                  defaultValue={editMode?.unit ?? ""}
                  placeholder="Strip, Botol, Tube"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="med-price">Harga satuan (Rp)</Label>
                <Input
                  id="med-price"
                  required
                  name="price"
                  type="number"
                  min="0"
                  step="100"
                  placeholder="Contoh: 15000"
                  defaultValue={editMode ? Number(editMode.price) : ""}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="med-min-stock">Stok minimum</Label>
                <Input
                  id="med-min-stock"
                  required
                  name="minimumStock"
                  type="number"
                  min="0"
                  defaultValue={editMode?.minimumStock ?? 10}
                />
              </div>

              <MedicineImageInput
                defaultImageUrl={
                  editMode ? getMedicineImageUrl(editMode.code, editMode.name, editMode.imageUrl) : null
                }
              />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <SubmitButton pendingLabel="Menyimpan...">
                  {editMode ? "Simpan Perubahan" : "Simpan Master Obat"}
                </SubmitButton>
                {editMode ? (
                  <Button asChild variant="outline">
                    <Link href="/staf/farmasi/obat">Batal</Link>
                  </Button>
                ) : null}
              </div>
            </form>

            {editMode ? (
              <div className="border-line mt-5 flex items-center justify-between border-t pt-4">
                <span className="text-ink-soft text-xs">
                  Status saat ini: {editMode.isActive ? "Aktif" : "Nonaktif"}
                </span>
                <form action={setMedicineActive}>
                  <input type="hidden" name="id" value={editMode.id} />
                  <input type="hidden" name="active" value={editMode.isActive ? "no" : "yes"} />
                  <SubmitButton
                    variant={editMode.isActive ? "destructive-outline" : "secondary"}
                    size="sm"
                    pendingLabel="Memproses..."
                  >
                    {editMode.isActive ? "Nonaktifkan Obat" : "Aktifkan Obat"}
                  </SubmitButton>
                </form>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Form Stok Masuk / Batch Baru */}
        <Card className="border-line bg-surface shadow-card flex flex-col border">
          <CardHeader className="border-line border-b">
            <CardTitle className="text-ink-strong flex items-center gap-2 text-base font-semibold">
              <PackagePlus aria-hidden="true" className="text-primary-700 size-5" />
              Stok Masuk / Batch Baru
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col p-5">
            <form action={receiveStock} className="flex flex-1 flex-col justify-between gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="batch-medicine">Pilih obat aktif</Label>
                <NativeSelect
                  id="batch-medicine"
                  required
                  name="medicineId"
                  defaultValue={selectedMedicineId}
                >
                  <option value="" disabled>
                    Pilih obat aktif
                  </option>
                  {allActiveMedicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code}: {m.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="batch-number">No. batch</Label>
                <Input
                  id="batch-number"
                  required
                  name="batchNumber"
                  defaultValue={autoBatchNumber}
                  placeholder={autoBatchNumber}
                  className="font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="batch-expiry">Tanggal kedaluwarsa</Label>
                <Input id="batch-expiry" required name="expiryDate" type="date" />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="batch-qty">Jumlah masuk</Label>
                <Input
                  id="batch-qty"
                  required
                  name="quantity"
                  type="number"
                  min="1"
                  placeholder="Jumlah"
                />
              </div>
              </div>

              <div className="pt-1">
                <SubmitButton pendingLabel="Mencatat...">Catat Stok Masuk</SubmitButton>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Daftar Batch untuk Obat Terpilih */}
      {edit ? (
        <Card className="border-line bg-surface shadow-card overflow-hidden border">
          <CardHeader className="border-line border-b">
            <CardTitle className="text-ink-strong text-base font-semibold">
              Batch Aktif — {edit.name}
            </CardTitle>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-line bg-paper text-ink-soft border-b text-xs font-medium">
                <tr>
                  <th className="px-5 py-2.5 whitespace-nowrap">Batch</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Kedaluwarsa</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Jumlah</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Status</th>
                  <th className="px-5 py-2.5 whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-line divide-y">
                {edit.batches.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-ink-muted px-5 py-4 text-xs">
                      Belum ada stok batch aktif untuk obat ini.
                    </td>
                  </tr>
                ) : (
                  edit.batches.map((b) => {
                    const legacy = b.batchNumber === "LEGACY-PERLU-VERIFIKASI";
                    const isExpired = !legacy && b.expiryDate <= now;
                    const isSoon = !legacy && !isExpired && b.expiryDate <= soon;

                    return (
                      <tr key={b.id}>
                        <td className="text-ink-strong px-5 py-2.5 font-mono text-xs">
                          {b.batchNumber}
                        </td>
                        <td className="tabular text-ink px-4 py-2.5 whitespace-nowrap">
                          {legacy
                            ? "Belum diverifikasi"
                            : b.expiryDate.toLocaleDateString("id-ID", { timeZone: "UTC" })}
                        </td>
                        <td className="tabular text-ink-strong px-4 py-2.5 font-medium">
                          {b.quantity}
                        </td>
                        <td className="px-4 py-2.5">
                          {legacy ? (
                            <StatusBadge variant="warning" icon={AlertCircle}>
                              Perlu verifikasi
                            </StatusBadge>
                          ) : isExpired ? (
                            <StatusBadge variant="danger" icon={AlertTriangle}>
                              Kedaluwarsa
                            </StatusBadge>
                          ) : isSoon ? (
                            <StatusBadge variant="warning" icon={Clock}>
                              Segera kedaluwarsa
                            </StatusBadge>
                          ) : (
                            <StatusBadge variant="success" icon={CheckCircle2}>
                              Baik
                            </StatusBadge>
                          )}
                        </td>
                        <td className="px-5 py-2.5">
                          {legacy ? (
                            <form
                              action={verifyLegacyBatch}
                              className="flex flex-wrap items-center gap-2"
                            >
                              <input type="hidden" name="batchId" value={b.id} />
                              <Input
                                name="batchNumber"
                                required
                                placeholder="No. batch fisik"
                                aria-label="Nomor batch fisik"
                                className="h-8 w-32 text-xs"
                              />
                              <Input
                                name="expiryDate"
                                required
                                type="date"
                                aria-label="Tanggal kedaluwarsa fisik"
                                className="h-8 w-36 text-xs"
                              />
                              <SubmitButton
                                size="sm"
                                variant="outline"
                                className="h-8"
                                pendingLabel="Memverifikasi..."
                              >
                                Verifikasi
                              </SubmitButton>
                            </form>
                          ) : isExpired ? (
                            <form action={writeOffExpiredBatch}>
                              <input type="hidden" name="batchId" value={b.id} />
                              <SubmitButton
                                size="sm"
                                variant="destructive-outline"
                                pendingLabel="Menghapus..."
                              >
                                Hapus batch kedaluwarsa
                              </SubmitButton>
                            </form>
                          ) : (
                            <span className="text-ink-muted text-xs">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
