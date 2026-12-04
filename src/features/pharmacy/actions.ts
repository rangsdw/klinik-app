"use server";

import { db } from "@/lib/db";
import { jakartaTodayStr, parseDateOnlyUtc } from "@/lib/date";
import { requireStaffType } from "@/lib/rbac";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma, PharmacyStatus } from "@prisma/client";

const route = "/staf/farmasi";
const LEGACY_BATCH = "LEGACY-PERLU-VERIFIKASI";

const ERROR_MESSAGES: Record<string, string> = {
  legacy: "Stok lama belum memiliki data kedaluwarsa valid. Verifikasi batch fisik sebelum penyerahan.",
  stock: "Stok tidak cukup atau obat tidak aktif. Penyerahan dibatalkan.",
  state: "Status resep sudah berubah. Muat ulang halaman.",
  quantity: "Jumlah obat tidak valid.",
  invalid: "Permintaan tidak valid.",
  retry: "Gagal menyimpan. Coba lagi.",
};

async function executeFefoDispense(
  tx: Prisma.TransactionClient,
  id: string,
  actorId: string,
  today: Date,
) {
  const items = await tx.prescriptionItem.findMany({
    where: { medicalRecordId: id },
    select: {
      medicineId: true,
      quantity: true,
    },
  });

  const totals = new Map<string, number>();

  for (const item of items) {
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
      throw new Error("quantity");
    }

    const total = (totals.get(item.medicineId) ?? 0) + item.quantity;
    if (!Number.isSafeInteger(total)) {
      throw new Error("quantity");
    }

    totals.set(item.medicineId, total);
  }

  for (const [medicineId, quantity] of [...totals.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    // FEFO: hanya batch valid dan terverifikasi.
    const batches = await tx.medicineBatch.findMany({
      where: {
        medicineId,
        quantity: { gt: 0 },
        batchNumber: { not: LEGACY_BATCH },
        expiryDate: { gt: today },
      },
      orderBy: [{ expiryDate: "asc" }, { receivedAt: "asc" }, { id: "asc" }],
    });

    const availableStock = batches.reduce((sum, batch) => sum + batch.quantity, 0);

    // Batch legacy tidak boleh digunakan.
    if (availableStock < quantity) {
      const legacyBatch = await tx.medicineBatch.findFirst({
        where: {
          medicineId,
          batchNumber: LEGACY_BATCH,
          quantity: { gt: 0 },
        },
        select: { id: true },
      });

      if (legacyBatch) {
        throw new Error("legacy");
      }

      throw new Error("stock");
    }

    // Potong stok master obat.
    const result = await tx.medicine.updateMany({
      where: {
        id: medicineId,
        isActive: true,
        stock: { gte: quantity },
      },
      data: {
        stock: { decrement: quantity },
      },
    });

    if (result.count !== 1) {
      throw new Error("stock");
    }

    const medicine = await tx.medicine.findUniqueOrThrow({
      where: { id: medicineId },
      select: { stock: true },
    });

    let remaining = quantity;
    let balanceAfter = medicine.stock + quantity;

    // Potong stok berdasarkan urutan FEFO.
    for (const batch of batches) {
      if (remaining === 0) break;

      const take = Math.min(remaining, batch.quantity);

      const changed = await tx.medicineBatch.updateMany({
        where: {
          id: batch.id,
          medicineId,
          batchNumber: { not: LEGACY_BATCH },
          expiryDate: { gt: today },
          quantity: { gte: take },
        },
        data: {
          quantity: { decrement: take },
        },
      });

      if (changed.count !== 1) {
        throw new Error("stock");
      }

      remaining -= take;
      balanceAfter -= take;

      // Catat pengeluaran pada kartu stok.
      await tx.stockLog.create({
        data: {
          medicineId,
          batchId: batch.id,
          type: "OUT",
          quantity: take,
          balanceAfter,
          actorId,
          note: `Penyerahan e-resep ${id}`,
        },
      });
    }

    if (remaining !== 0) {
      throw new Error("stock");
    }
  }
}

function revalidatePharmacyPages() {
  revalidatePath(route);
  revalidatePath("/staf/farmasi/obat");
  revalidatePath("/staf/kasir");
  revalidatePath("/pasien/riwayat");
  revalidatePath("/dokter/obat");
  revalidatePath("/dokter/periksa");
  revalidatePath("/dokter");
}

export async function dispensePrescriptionDirect(
  id: string,
): Promise<{ ok: boolean; message?: string }> {
  const user = await requireStaffType("PHARMACY");
  if (!id || typeof id !== "string") {
    return { ok: false, message: ERROR_MESSAGES.invalid };
  }

  try {
    await db.$transaction(
      async (tx) => {
        const now = new Date();
        const today = parseDateOnlyUtc(jakartaTodayStr());

        const existing = await tx.medicalRecord.findFirst({
          where: {
            id,
            pharmacyStatus: { in: ["WAITING", "PROCESSING", "READY"] },
            prescriptions: { some: {} },
            appointment: { status: "COMPLETED" },
          },
          select: {
            pharmacyReceivedAt: true,
            pharmacyReadyAt: true,
          },
        });

        if (!existing) {
          throw new Error("state");
        }

        const updated = await tx.medicalRecord.updateMany({
          where: {
            id,
            pharmacyStatus: { in: ["WAITING", "PROCESSING", "READY"] },
          },
          data: {
            pharmacyStatus: "DISPENSED",
            pharmacyReceivedAt: existing.pharmacyReceivedAt ?? now,
            pharmacyReadyAt: existing.pharmacyReadyAt ?? now,
            pharmacyDispensedAt: now,
            pharmacyDispensedBy: user.id,
          },
        });

        if (updated.count !== 1) {
          throw new Error("state");
        }

        await executeFefoDispense(tx, id, user.id, today);
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  } catch (e) {
    const code =
      e instanceof Error && ["state", "stock", "quantity", "legacy"].includes(e.message)
        ? e.message
        : "retry";
    return { ok: false, message: ERROR_MESSAGES[code] ?? ERROR_MESSAGES.retry };
  }

  revalidatePharmacyPages();
  return { ok: true, message: "Obat berhasil diserahkan & etiket siap dicetak." };
}

export async function advancePrescription(formData: FormData): Promise<void> {
  const user = await requireStaffType("PHARMACY");
  const id = formData.get("id");
  const target = formData.get("target");

  if (
    typeof id !== "string" ||
    !id ||
    (target !== "PROCESSING" && target !== "READY" && target !== "DISPENSED")
  ) {
    redirect(`${route}?error=invalid`);
  }

  if (target === "DISPENSED" && formData.get("verified") !== "yes") {
    redirect(`${route}?error=verification`);
  }

  const previous: Record<string, PharmacyStatus> = {
    PROCESSING: "WAITING",
    READY: "PROCESSING",
    DISPENSED: "READY",
  };

  let error = "";

  try {
    await db.$transaction(
      async (tx) => {
        const now = new Date();
        const today = parseDateOnlyUtc(jakartaTodayStr());

        const updated = await tx.medicalRecord.updateMany({
          where: {
            id,
            pharmacyStatus: previous[target],
            prescriptions: { some: {} },
            appointment: { status: "COMPLETED" },
          },
          data: {
            pharmacyStatus: target,
            ...(target === "PROCESSING"
              ? { pharmacyReceivedAt: now }
              : target === "READY"
              ? { pharmacyReadyAt: now }
              : {
                  pharmacyDispensedAt: now,
                  pharmacyDispensedBy: user.id,
                }),
          },
        });

        if (updated.count !== 1) {
          throw new Error("state");
        }

        if (target === "DISPENSED") {
          await executeFefoDispense(tx, id, user.id, today);
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  } catch (e) {
    error =
      e instanceof Error && ["state", "stock", "quantity", "legacy"].includes(e.message)
        ? e.message
        : "retry";
  }

  revalidatePharmacyPages();
  redirect(error ? `${route}?error=${error}` : `${route}?success=1`);
}
