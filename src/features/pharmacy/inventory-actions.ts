
"use server";

import { db } from "@/lib/db";
import { jakartaTodayStr, parseDateOnlyUtc } from "@/lib/date";
import { requireStaffType } from "@/lib/rbac";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Prisma, DrugClass } from "@prisma/client";

const base = "/staf/farmasi/obat";
const LEGACY_BATCH = "LEGACY-PERLU-VERIFIKASI";

function revalidateInventoryAndDoctorPages() {
  revalidatePath(base);
  revalidatePath(`${base}/kelola`);
  revalidatePath("/staf/farmasi");
  revalidatePath("/staf/kasir");
  revalidatePath("/dokter/obat");
  revalidatePath("/dokter/periksa");
}

const formText = (fd: FormData, key: string, max = 150) =>
  String(fd.get(key) ?? "").trim().slice(0, max);

const number = (fd: FormData, key: string) =>
  Number(fd.get(key));

function errorMessage(error: unknown) {
  if (
    error instanceof Error &&
    ["invalid", "duplicate", "notfound", "expired", "legacy", "stock", "in_use"].includes(
      error.message
    )
  ) {
    return error.message;
  }

  return "failed";
}

// Tambah dan edit master obat
export async function saveMedicine(fd: FormData): Promise<void> {
  await requireStaffType("PHARMACY");

  const id = formText(fd, "id");
  const code = formText(fd, "code", 50).toUpperCase();
  const name = formText(fd, "name");
  const category = formText(fd, "category", 100);
  const drugClass = formText(fd, "drugClass");

  if (
    drugClass &&
    !Object.values(DrugClass).includes(drugClass as DrugClass)
  ) {
    redirect(`${base}?error=invalid`);
  }

  const dosageForm = formText(fd, "dosageForm", 50);
  const unit = formText(fd, "unit", 50);
  const price = number(fd, "price");
  const minimumStock = number(fd, "minimumStock");
  const imageEntry = fd.get("image");
  const imageFile =
    imageEntry instanceof File && imageEntry.size > 0 ? imageEntry : null;

  if (
    imageFile &&
    (imageFile.size > 5 * 1024 * 1024 ||
      !["image/webp", "image/png", "image/jpeg"].includes(imageFile.type))
  ) {
    redirect(`${base}?error=invalid`);
  }

  if (
    !code ||
    !name ||
    !dosageForm ||
    !unit ||
    !Number.isFinite(price) ||
    price < 0 ||
    price > 9999999999 ||
    !Number.isSafeInteger(minimumStock) ||
    minimumStock < 0 ||
    minimumStock > 1000000
  ) {
    redirect(`${base}?error=invalid`);
  }

  let uploadedImageUrl: string | undefined;
  if (imageFile) {
    const ext =
      imageFile.type === "image/png"
        ? "png"
        : imageFile.type === "image/jpeg"
          ? "jpg"
          : "webp";
    const safeCode = code.toLowerCase().replace(/[^a-z0-9-_]/g, "") || "med";
    const fileName = `${safeCode}-${Date.now()}.${ext}`;
    const targetDir = path.join(process.cwd(), "public", "images", "medicines");
    await mkdir(targetDir, { recursive: true });
    const bytes = Buffer.from(await imageFile.arrayBuffer());
    await writeFile(path.join(targetDir, fileName), bytes);
    uploadedImageUrl = `/images/medicines/${fileName}`;
  }

  try {
    const data = {
      code,
      name,
      category: category || null,
      drugClass: drugClass ? (drugClass as DrugClass) : null,
      dosageForm,
      unit,
      price: new Prisma.Decimal(price.toFixed(2)),
      minimumStock,
      ...(uploadedImageUrl ? { imageUrl: uploadedImageUrl } : {}),
    };

    if (id) {
      const result = await db.medicine.updateMany({
        where: { id },
        data,
      });

      if (!result.count) {
        throw new Error("notfound");
      }
    } else {
      await db.medicine.create({
        data: {
          ...data,
          stock: 0,
        },
      });
    }
  } catch (e) {
    redirect(
      `${base}?error=${
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002"
          ? "duplicate"
          : errorMessage(e)
      }`
    );
  }

  revalidateInventoryAndDoctorPages();
  redirect(`${base}?success=1`);
}

// Mengaktifkan atau menonaktifkan obat
export async function setMedicineActive(fd: FormData): Promise<void> {
  await requireStaffType("PHARMACY");

  const id = formText(fd, "id");
  const active = formText(fd, "active") === "yes";

  if (!id) {
    redirect(`${base}?error=invalid`);
  }

  try {
    await db.$transaction(
      async (tx) => {
        if (!active) {
          const activePrescriptionCount = await tx.prescriptionItem.count({
            where: {
              medicineId: id,
              medicalRecord: {
                pharmacyStatus: { in: ["WAITING", "PROCESSING", "READY"] },
                appointment: { status: { in: ["IN_PROGRESS", "COMPLETED"] } },
              },
            },
          });

          if (activePrescriptionCount > 0) {
            throw new Error("in_use");
          }
        }

        const result = await tx.medicine.updateMany({
          where: { id },
          data: {
            isActive: active,
          },
        });

        if (!result.count) {
          throw new Error("notfound");
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (e) {
    const code = errorMessage(e);
    if (code === "in_use") {
      redirect(`${base}/kelola?edit=${encodeURIComponent(id)}&error=in_use`);
    }
    redirect(`${base}?error=${code}`);
  }

  revalidateInventoryAndDoctorPages();
  redirect(`${base}?success=1`);
}

// Penerimaan stok dan batch obat
export async function receiveStock(fd: FormData): Promise<void> {
  const user = await requireStaffType("PHARMACY");

  const medicineId = formText(fd, "medicineId");
  const batchNumber = formText(fd, "batchNumber", 100).toUpperCase();

  // Kode batch legacy hanya digunakan untuk migrasi data lama.
  // Tidak diperbolehkan untuk penerimaan stok baru.
  if (batchNumber === LEGACY_BATCH) {
    redirect(`${base}?error=invalid`);
  }

  const expiryText = formText(fd, "expiryDate", 10);
  const quantity = number(fd, "quantity");
  const note = formText(fd, "note", 255);

  const expiryDate = new Date(`${expiryText}T00:00:00.000Z`);
  const today = parseDateOnlyUtc(jakartaTodayStr());

  // Validasi penerimaan stok.
  if (
    !medicineId ||
    !batchNumber ||
    !/^\d{4}-\d{2}-\d{2}$/.test(expiryText) ||
    Number.isNaN(expiryDate.getTime()) ||
    expiryDate.toISOString().slice(0, 10) !== expiryText ||
    expiryDate <= today ||
    !Number.isSafeInteger(quantity) ||
    quantity <= 0 ||
    quantity > 1000000
  ) {
    redirect(`${base}?error=invalid`);
  }

  try {
    await db.$transaction(
      async (tx) => {
        const medicine = await tx.medicine.findFirst({
          where: {
            id: medicineId,
            isActive: true,
          },
        });

        if (!medicine) {
          throw new Error("notfound");
        }

        // Periksa apakah nomor batch sudah tersedia.
        const existingBatch = await tx.medicineBatch.findUnique({
          where: {
            medicineId_batchNumber: {
              medicineId,
              batchNumber,
            },
          },
        });

        // Nomor batch yang sama harus memiliki expiry yang sama.
        if (
          existingBatch &&
          existingBatch.expiryDate.toISOString().slice(0, 10) !==
            expiryText
        ) {
          throw new Error("invalid");
        }

        // Buat batch baru atau tambah jumlah batch yang tersedia.
        const batch = await tx.medicineBatch.upsert({
          where: {
            medicineId_batchNumber: {
              medicineId,
              batchNumber,
            },
          },
          create: {
            medicineId,
            batchNumber,
            expiryDate,
            quantity,
          },
          update: {
            quantity: {
              increment: quantity,
            },
          },
        });

        // Pastikan tanggal kedaluwarsa tetap konsisten.
        if (
          batch.expiryDate.toISOString().slice(0, 10) !== expiryText
        ) {
          throw new Error("invalid");
        }

        // Tambahkan stok pada master obat.
        const updated = await tx.medicine.update({
          where: {
            id: medicineId,
          },
          data: {
            stock: {
              increment: quantity,
            },
          },
        });

        // Catat transaksi stok masuk pada kartu stok.
        await tx.stockLog.create({
          data: {
            medicineId,
            batchId: batch.id,
            type: "IN",
            quantity,
            balanceAfter: updated.stock,
            actorId: user.id,
            note: note || "Penerimaan stok",
          },
        });
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,
      }
    );
  } catch (e) {
    redirect(`${base}?error=${errorMessage(e)}`);
  }

  revalidateInventoryAndDoctorPages();
  redirect(`${base}?success=1`);
}

// Verifikasi batch legacy menjadi nomor batch & tanggal kedaluwarsa valid
export async function verifyLegacyBatch(fd: FormData): Promise<void> {
  const user = await requireStaffType("PHARMACY");

  const batchId = formText(fd, "batchId");
  const batchNumber = formText(fd, "batchNumber", 100).toUpperCase();
  const expiryText = formText(fd, "expiryDate", 10);

  const expiryDate = new Date(`${expiryText}T00:00:00.000Z`);
  const today = parseDateOnlyUtc(jakartaTodayStr());

  if (
    !batchId ||
    !batchNumber ||
    batchNumber === LEGACY_BATCH ||
    !/^\d{4}-\d{2}-\d{2}$/.test(expiryText) ||
    Number.isNaN(expiryDate.getTime()) ||
    expiryDate.toISOString().slice(0, 10) !== expiryText ||
    expiryDate <= today
  ) {
    redirect(`${base}?error=invalid`);
  }

  let errCode = "";
  try {
    await db.$transaction(
      async (tx) => {
        const legacy = await tx.medicineBatch.findFirst({
          where: { id: batchId, batchNumber: LEGACY_BATCH, quantity: { gt: 0 } },
          include: { medicine: { select: { id: true, stock: true } } },
        });
        if (!legacy) {
          throw new Error("notfound");
        }

        const existingTarget = await tx.medicineBatch.findUnique({
          where: {
            medicineId_batchNumber: {
              medicineId: legacy.medicineId,
              batchNumber,
            },
          },
        });

        let targetBatchId = legacy.id;

        if (existingTarget) {
          if (existingTarget.expiryDate.toISOString().slice(0, 10) !== expiryText) {
            throw new Error("duplicate");
          }
          await tx.stockLog.updateMany({
            where: { batchId: legacy.id },
            data: { batchId: existingTarget.id },
          });
          await tx.medicineBatch.update({
            where: { id: existingTarget.id },
            data: { quantity: { increment: legacy.quantity } },
          });
          await tx.medicineBatch.delete({ where: { id: legacy.id } });
          targetBatchId = existingTarget.id;
        } else {
          await tx.medicineBatch.update({
            where: { id: legacy.id },
            data: { batchNumber, expiryDate },
          });
        }

        await tx.stockLog.create({
          data: {
            medicineId: legacy.medicineId,
            batchId: targetBatchId,
            type: "IN",
            quantity: 0,
            balanceAfter: legacy.medicine.stock,
            actorId: user.id,
            note: `Verifikasi batch legacy menjadi ${batchNumber} (${legacy.quantity} unit)`,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (e) {
    errCode = errorMessage(e);
  }

  if (errCode) {
    redirect(`${base}?error=${errCode}`);
  }
  revalidateInventoryAndDoctorPages();
  redirect(`${base}?success=1`);
}

// Musnahkan (write-off) stok batch yang sudah kedaluwarsa agar Medicine.stock tetap sinkron
export async function writeOffExpiredBatch(fd: FormData): Promise<void> {
  const user = await requireStaffType("PHARMACY");
  const batchId = formText(fd, "batchId");

  if (!batchId) {
    redirect(`${base}?error=invalid`);
  }

  const today = parseDateOnlyUtc(jakartaTodayStr());
  let errCode = "";

  try {
    await db.$transaction(
      async (tx) => {
        const batch = await tx.medicineBatch.findFirst({
          where: {
            id: batchId,
            quantity: { gt: 0 },
            batchNumber: { not: LEGACY_BATCH },
            expiryDate: { lte: today },
          },
          include: { medicine: { select: { id: true, stock: true } } },
        });
        if (!batch) {
          throw new Error("notfound");
        }

        const cleared = await tx.medicineBatch.updateMany({
          where: { id: batch.id, quantity: batch.quantity },
          data: { quantity: 0 },
        });
        if (cleared.count !== 1) {
          throw new Error("stock");
        }

        const decrementAmount = Math.min(batch.medicine.stock, batch.quantity);
        const updatedMedicine = await tx.medicine.update({
          where: { id: batch.medicineId },
          data: { stock: { decrement: decrementAmount } },
          select: { stock: true },
        });

        await tx.stockLog.create({
          data: {
            medicineId: batch.medicineId,
            batchId: batch.id,
            type: "OUT",
            quantity: batch.quantity,
            balanceAfter: updatedMedicine.stock,
            actorId: user.id,
            note: `Pemusnahan batch kedaluwarsa ${batch.batchNumber}`,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (e) {
    errCode = errorMessage(e);
  }

  if (errCode) {
    redirect(`${base}?error=${errCode}`);
  }
  revalidateInventoryAndDoctorPages();
  redirect(`${base}?success=1`);
}
