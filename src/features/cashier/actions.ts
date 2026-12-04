"use server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaffType } from "@/lib/rbac";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

export async function recordPayment(fd: FormData): Promise<void> {
  const user = await requireStaffType("CASHIER");
  const id = String(fd.get("recordId") ?? "");
  const fee = String(fd.get("serviceFee") ?? "");
  const procedure = String(fd.get("procedureFee") ?? "");
  const expectedMedicineRaw = String(fd.get("expectedMedicineTotal") ?? "");
  const method = String(fd.get("method") ?? "");
  if (
    !id ||
    !/^\d{1,9}(\.\d{1,2})?$/.test(fee) ||
    !/^\d{1,9}(\.\d{1,2})?$/.test(procedure) ||
    (expectedMedicineRaw && !/^\d{1,9}(\.\d{1,2})?$/.test(expectedMedicineRaw)) ||
    !["CASH", "TRANSFER", "QRIS"].includes(method) ||
    fd.get("confirmed") !== "yes"
  ) {
    redirect("/staf/kasir?error=invalid");
  }

  let errCode = "";
  try {
    await db.$transaction(async (tx) => {
      const record = await tx.medicalRecord.findFirst({ where: { id, appointment: { status: "COMPLETED" }, payment: null }, include: { patient: true, prescriptions: { include: { medicine: true } } } });
      if (!record || (record.prescriptions.length && record.pharmacyStatus !== "DISPENSED")) throw new Error("not-ready");
      const serviceFee = new Prisma.Decimal(fee);
      const procedureFee = new Prisma.Decimal(procedure);
      const items = record.prescriptions.map(p => ({ name: p.medicine.name, quantity: p.quantity, unitPrice: p.medicine.price }));
      const medicineSubtotal = items.reduce(
        (sum, item) => sum.plus(item.unitPrice.mul(item.quantity)),
        new Prisma.Decimal(0),
      );
      if (expectedMedicineRaw && !medicineSubtotal.eq(new Prisma.Decimal(expectedMedicineRaw))) {
        throw new Error("price_changed");
      }
      const total = medicineSubtotal.plus(serviceFee).plus(procedureFee);
      if (total.gt("9999999999.99")) throw new Error("invalid");
      await tx.payment.create({ data: { medicalRecordId: id, patientName: record.patient.name, cashierId: user.id, cashierName: user.name, serviceFee, procedureFee, total, method, items: { create: items } } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    errCode = error instanceof Error && error.message === "price_changed" ? "price_changed" : "failed";
  }
  if (errCode) {
    redirect(`/staf/kasir?error=${errCode}`);
  }
  revalidatePath("/staf/kasir");
  revalidatePath("/pasien/riwayat");
  redirect("/staf/kasir?success=1");
}
