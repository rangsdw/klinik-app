
"use server";

import { db } from "@/lib/db";
import { jakartaTodayStr, parseDateOnlyUtc } from "@/lib/date";
import { requireStaffType } from "@/lib/rbac";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma, PharmacyStatus } from "@prisma/client";

const route = "/staf/farmasi";
const LEGACY_BATCH = "LEGACY-PERLU-VERIFIKASI";

export async function advancePrescription(
  formData: FormData
): Promise<void> {
  const user = await requireStaffType("PHARMACY");
  const id = formData.get("id");
  const target = formData.get("target");

  if (
    typeof id !== "string" ||
    !id ||
    (target !== "PROCESSING" &&
      target !== "READY" &&
      target !== "DISPENSED")
  ) {
    redirect(`${route}?error=invalid`);
  }

  if (
    target === "DISPENSED" &&
    formData.get("verified") !== "yes"
  ) {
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
          const items = await tx.prescriptionItem.findMany({
            where: { medicalRecordId: id },
            select: {
              medicineId: true,
              quantity: true,
            },
          });

          const totals = new Map<string, number>();

          for (const item of items) {
            if (
              !Number.isSafeInteger(item.quantity) ||
              item.quantity <= 0
            ) {
              throw new Error("quantity");
            }

            const total =
              (totals.get(item.medicineId) ?? 0) +
              item.quantity;

            if (!Number.isSafeInteger(total)) {
              throw new Error("quantity");
            }

            totals.set(item.medicineId, total);
          }

          for (const [medicineId, quantity] of [
            ...totals.entries(),
          ].sort(([a], [b]) => a.localeCompare(b))) {

            // FEFO: hanya batch valid dan terverifikasi.
            const batches = await tx.medicineBatch.findMany({
              where: {
                medicineId,
                quantity: { gt: 0 },
                batchNumber: { not: LEGACY_BATCH },
                expiryDate: { gt: today },
              },
              orderBy: [
                { expiryDate: "asc" },
                { receivedAt: "asc" },
                { id: "asc" },
              ],
            });

            const availableStock = batches.reduce(
              (sum, batch) => sum + batch.quantity,
              0
            );

            // Batch legacy tidak boleh digunakan.
            if (availableStock < quantity) {
              const legacyBatch =
                await tx.medicineBatch.findFirst({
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

            const medicine =
              await tx.medicine.findUniqueOrThrow({
                where: { id: medicineId },
                select: { stock: true },
              });

            let remaining = quantity;
            let balanceAfter = medicine.stock + quantity;

            // Potong stok berdasarkan urutan FEFO.
            for (const batch of batches) {
              if (remaining === 0) break;

              const take = Math.min(
                remaining,
                batch.quantity
              );

              const changed =
                await tx.medicineBatch.updateMany({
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
                  actorId: user.id,
                  note: `Penyerahan e-resep ${id}`,
                },
              });
            }

            // Pastikan seluruh kebutuhan resep terpenuhi.
            if (remaining !== 0) {
              throw new Error("stock");
            }
          }
        }
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,
      }
    );
  } catch (e) {
    error =
      e instanceof Error &&
      ["state", "stock", "quantity", "legacy"].includes(
        e.message
      )
        ? e.message
        : "retry";
  }

  revalidatePath(route);
  revalidatePath("/staf/farmasi/obat");
  revalidatePath("/staf/kasir");
  revalidatePath("/dokter/obat");
  revalidatePath("/dokter/periksa");
  revalidatePath("/dokter");

  redirect(
    error
      ? `${route}?error=${error}`
      : `${route}?success=1`
  );
}
