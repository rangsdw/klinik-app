"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/rbac";
import { db } from "@/lib/db";
import { jakartaTodayStr, parseDateOnlyUtc, toDateInput } from "@/lib/date";
import { type ActionResult, firstErrors } from "@/lib/action-result";
import { nextQueueNumber } from "@/features/appointments/service";
import {
  doctorAllowedStatusSchema,
  updateScheduleSchema,
  type UpdateScheduleInput,
  saveSoapRecordSchema,
  type SaveSoapRecordInput,
} from "./schemas";
import { Prisma, type AppointmentStatus } from "@prisma/client";

function revalidateDoctorAndQueuePages(appointmentId?: string) {
  revalidatePath("/dokter");
  revalidatePath("/dokter/periksa");
  revalidatePath("/dokter/pasien");
  revalidatePath("/staf/pendaftaran/antrean");
  revalidatePath("/staf/pendaftaran");
  revalidatePath("/pasien/antrean");
  revalidatePath("/pasien");
  if (appointmentId) {
    revalidatePath(`/dokter/periksa/${appointmentId}`);
  }
}

export async function updateScheduleAction(
  appointmentId: string,
  input: UpdateScheduleInput,
): Promise<ActionResult> {
  const doctor = await requireRole("DOCTOR");
  const parsed = updateScheduleSchema.safeParse(input);
  if (!parsed.success) {
    const firstFieldError = Object.values(parsed.error.flatten().fieldErrors).flat()[0];
    return {
      ok: false,
      message: firstFieldError,
      fieldErrors: firstErrors(parsed.error.flatten().fieldErrors),
    };
  }

  const newDate = parseDateOnlyUtc(parsed.data.appointmentDate);
  const todayStr = jakartaTodayStr();

  try {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM appointments WHERE id = ${appointmentId} FOR UPDATE`;

      const appointment = await tx.appointment.findUnique({
        where: { id: appointmentId },
        include: {
          medicalRecord: {
            select: {
              id: true,
              pharmacyStatus: true,
              payment: { select: { id: true } },
            },
          },
        },
      });

      if (!appointment || appointment.doctorId !== doctor.id) {
        throw new Error("NOT_FOUND");
      }
      if (!["CONFIRMED", "IN_PROGRESS"].includes(appointment.status)) {
        throw new Error("STATUS_LOCKED");
      }
      if (appointment.medicalRecord?.payment) {
        throw new Error("PAYMENT_LOCKED");
      }
      if (appointment.medicalRecord && appointment.medicalRecord.pharmacyStatus !== "WAITING") {
        throw new Error("PHARMACY_LOCKED");
      }

      const oldDateStr = toDateInput(appointment.appointmentDate);
      const dateChanged = parsed.data.appointmentDate !== oldDateStr;

      if (dateChanged) {
        if (parsed.data.appointmentDate < todayStr) {
          throw new Error("PAST_DATE");
        }
        if (appointment.status === "IN_PROGRESS" || parsed.data.status === "IN_PROGRESS") {
          throw new Error("CANNOT_MOVE_IN_PROGRESS");
        }
      }

      if (parsed.data.status === "IN_PROGRESS" && parsed.data.appointmentDate !== todayStr) {
        throw new Error("NOT_TODAY");
      }

      const now = new Date();
      const nextQueue = dateChanged
        ? await nextQueueNumber(tx, doctor.id, parsed.data.appointmentDate)
        : appointment.queueNumber;

      await tx.appointment.update({
        where: { id: appointmentId },
        data: {
          appointmentDate: newDate,
          startTime: parsed.data.startTime,
          endTime: parsed.data.endTime,
          status: parsed.data.status,
          ...(dateChanged
            ? {
                queueNumber: nextQueue,
                scheduleId: null,
                checkedInAt: null,
                checkedInByUserId: null,
                calledAt: null,
              }
            : parsed.data.status === "IN_PROGRESS"
              ? {
                  calledAt: appointment.calledAt ?? now,
                  checkedInAt: appointment.checkedInAt ?? now,
                }
              : {}),
        },
      });

      if (appointment.status !== parsed.data.status || dateChanged) {
        await tx.appointmentHistory.create({
          data: {
            appointmentId,
            status: parsed.data.status,
            notes: `Jadwal diubah oleh dr. ${doctor.name} ke ${parsed.data.appointmentDate} ${parsed.data.startTime}-${parsed.data.endTime}`,
            changedByUserId: doctor.id,
          },
        });
      }
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") {
        return { ok: false, message: "Janji temu tidak ditemukan atau Anda tidak memiliki akses." };
      }
      if (error.message === "STATUS_LOCKED") {
        return {
          ok: false,
          message: "Jadwal atau status janji yang sudah selesai/dibatalkan tidak dapat diubah.",
        };
      }
      if (error.message === "PAYMENT_LOCKED" || error.message === "PHARMACY_LOCKED") {
        return {
          ok: false,
          message: "Janji temu sudah diproses farmasi/kasir dan tidak dapat diubah lagi.",
        };
      }
      if (error.message === "PAST_DATE") {
        return { ok: false, message: "Tanggal tujuan tidak boleh di masa lalu." };
      }
      if (error.message === "CANNOT_MOVE_IN_PROGRESS") {
        return {
          ok: false,
          message: "Pemeriksaan yang sedang berlangsung tidak dapat dipindahkan ke tanggal lain.",
        };
      }
      if (error.message === "NOT_TODAY") {
        return {
          ok: false,
          message: "Status Sedang Diperiksa hanya berlaku untuk jadwal hari ini.",
        };
      }
    }
    return { ok: false, message: "Gagal memperbarui jadwal appointment." };
  }

  revalidateDoctorAndQueuePages(appointmentId);
  return { ok: true, message: "Jadwal appointment berhasil diperbarui." };
}

export async function setAppointmentStatusAction(
  appointmentId: string,
  status: AppointmentStatus,
): Promise<ActionResult> {
  const doctor = await requireRole("DOCTOR");
  const parsedStatus = doctorAllowedStatusSchema.safeParse(status);
  if (!parsedStatus.success) {
    return { ok: false, message: "Status janji temu tidak diizinkan." };
  }

  const nextStatus = parsedStatus.data;
  const todayStr = jakartaTodayStr();

  try {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM appointments WHERE id = ${appointmentId} FOR UPDATE`;

      const appointment = await tx.appointment.findUnique({
        where: { id: appointmentId },
        include: {
          medicalRecord: {
            select: {
              id: true,
              pharmacyStatus: true,
              payment: { select: { id: true } },
            },
          },
        },
      });

      if (!appointment || appointment.doctorId !== doctor.id) {
        throw new Error("NOT_FOUND");
      }
      if (!["CONFIRMED", "IN_PROGRESS"].includes(appointment.status)) {
        throw new Error("STATUS_LOCKED");
      }
      if (appointment.medicalRecord?.payment) {
        throw new Error("PAYMENT_LOCKED");
      }
      if (appointment.medicalRecord && appointment.medicalRecord.pharmacyStatus !== "WAITING") {
        throw new Error("PHARMACY_LOCKED");
      }
      if (nextStatus === "IN_PROGRESS" && toDateInput(appointment.appointmentDate) !== todayStr) {
        throw new Error("NOT_TODAY");
      }

      const now = new Date();
      await tx.appointment.update({
        where: { id: appointmentId },
        data: {
          status: nextStatus,
          ...(nextStatus === "IN_PROGRESS"
            ? {
                calledAt: appointment.calledAt ?? now,
                checkedInAt: appointment.checkedInAt ?? now,
              }
            : {}),
        },
      });

      await tx.appointmentHistory.create({
        data: {
          appointmentId,
          status: nextStatus,
          notes: `Status diubah menjadi ${nextStatus} oleh dr. ${doctor.name}`,
          changedByUserId: doctor.id,
        },
      });
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") {
        return { ok: false, message: "Akses tidak sah." };
      }
      if (error.message === "STATUS_LOCKED") {
        return {
          ok: false,
          message: "Status janji yang sudah selesai atau dibatalkan tidak dapat diubah.",
        };
      }
      if (error.message === "PAYMENT_LOCKED" || error.message === "PHARMACY_LOCKED") {
        return {
          ok: false,
          message: "Janji temu sudah diproses farmasi/kasir dan tidak dapat diubah.",
        };
      }
      if (error.message === "NOT_TODAY") {
        return {
          ok: false,
          message: "Pasien hanya dapat dipanggil pada tanggal janji temu hari ini.",
        };
      }
    }
    return { ok: false, message: "Gagal mengubah status antrean." };
  }

  revalidateDoctorAndQueuePages(appointmentId);
  return { ok: true, message: `Status antrean diubah ke ${nextStatus}.` };
}

export async function startExaminationAction(appointmentId: string): Promise<ActionResult> {
  const doctor = await requireRole("DOCTOR");
  const appointment = await db.appointment.findUnique({
    where: { id: appointmentId },
    include: { patient: { select: { name: true } } },
  });

  if (!appointment || appointment.doctorId !== doctor.id) {
    return { ok: false, message: "Janji temu tidak ditemukan atau akses ditolak." };
  }

  if (appointment.status === "PENDING") {
    return { ok: false, message: "Janji temu belum dikonfirmasi oleh staf pendaftaran." };
  }

  if (appointment.status === "IN_PROGRESS") {
    const now = new Date();
    if (!appointment.calledAt || !appointment.checkedInAt) {
      await db.appointment.update({
        where: { id: appointmentId },
        data: {
          calledAt: appointment.calledAt ?? now,
          checkedInAt: appointment.checkedInAt ?? now,
        },
      });
    }
    revalidateDoctorAndQueuePages(appointmentId);
    return { ok: true, message: `Pasien ${appointment.patient.name} sudah dalam pemeriksaan.` };
  }

  if (appointment.status !== "CONFIRMED") {
    return {
      ok: false,
      message: `Status janji temu sudah ${appointment.status} dan tidak dapat dipanggil.`,
    };
  }

  if (toDateInput(appointment.appointmentDate) !== jakartaTodayStr()) {
    return {
      ok: false,
      message: "Pasien hanya dapat dipanggil pada tanggal janji temu hari ini.",
    };
  }

  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.appointment.update({
      where: { id: appointmentId },
      data: {
        status: "IN_PROGRESS",
        calledAt: appointment.calledAt ?? now,
        checkedInAt: appointment.checkedInAt ?? now,
      },
    });

    await tx.appointmentHistory.create({
      data: {
        appointmentId,
        status: "IN_PROGRESS",
        notes: `Pasien ${appointment.patient.name} dipanggil ke ruang pemeriksaan oleh dr. ${doctor.name}`,
        changedByUserId: doctor.id,
      },
    });
  });

  revalidateDoctorAndQueuePages(appointmentId);
  return { ok: true, message: `Pemeriksaan pasien ${appointment.patient.name} dimulai.` };
}

export async function saveSoapRecordAction(
  input: SaveSoapRecordInput,
): Promise<ActionResult> {
  const doctor = await requireRole("DOCTOR");
  const parsed = saveSoapRecordSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, fieldErrors: firstErrors(parsed.error.flatten().fieldErrors) };
  }

  const {
    appointmentId,
    subjective,
    objective,
    assessment,
    plan,
    bloodPressure,
    bodyTemperature,
    bodyWeight,
    pulseRate,
    prescriptions,
    markCompleted,
  } = parsed.data;

  // Validasi awal: Diagnosis (Assessment) wajib diisi bila menyelesaikan sesi pemeriksaan
  if (markCompleted && (!assessment || !assessment.trim())) {
    return {
      ok: false,
      message: "Diagnosis (Assessment / ICD-10) wajib diisi sebelum menyelesaikan pemeriksaan pasien.",
    };
  }

  try {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM appointments WHERE id = ${appointmentId} FOR UPDATE`;

      const appointment = await tx.appointment.findUnique({
        where: { id: appointmentId },
      });

      if (!appointment || appointment.doctorId !== doctor.id) {
        throw new Error("NOT_FOUND");
      }

      if (!["CONFIRMED", "IN_PROGRESS", "COMPLETED"].includes(appointment.status)) {
        throw new Error(`INVALID_STATUS:${appointment.status}`);
      }

      const todayStr = jakartaTodayStr();
      if (appointment.status === "CONFIRMED" && toDateInput(appointment.appointmentDate) !== todayStr) {
        throw new Error("NOT_TODAY");
      }

      // 1. Cek apakah resep sudah dikunci kasir atau staf farmasi
      const existing = await tx.medicalRecord.findUnique({
        where: { appointmentId },
        select: {
          id: true,
          pharmacyStatus: true,
          payment: { select: { id: true } },
        },
      });
      if (existing?.payment) {
        throw new Error("PAYMENT_LOCKED");
      }
      if (existing && existing.pharmacyStatus !== "WAITING") {
        throw new Error("PHARMACY_LOCKED");
      }

      const effectiveCompleted = markCompleted || appointment.status === "COMPLETED";
      if (effectiveCompleted && (!assessment || !assessment.trim())) {
        throw new Error("ASSESSMENT_REQUIRED");
      }

      const prescriptionsToValidate: { medicineId: string; quantity: number }[] =
        prescriptions !== undefined
          ? prescriptions
          : effectiveCompleted && existing
            ? await tx.prescriptionItem.findMany({
                where: { medicalRecordId: existing.id },
                select: { medicineId: true, quantity: true },
              })
            : [];

      // 2. Validasi stok obat yang siap diserahkan (batch aktif, belum kedaluwarsa, & terverifikasi, dikurangi resep aktif lain)
      if (prescriptionsToValidate.length > 0) {
        const requestedTotals = new Map<string, number>();
        for (const item of prescriptionsToValidate) {
          requestedTotals.set(
            item.medicineId,
            (requestedTotals.get(item.medicineId) ?? 0) + item.quantity,
          );
        }

        const todayUtc = parseDateOnlyUtc(jakartaTodayStr());
        const medicineIds = [...requestedTotals.keys()];
        const [medicinesInDb, reservedGroups] = await Promise.all([
          tx.medicine.findMany({
            where: { id: { in: medicineIds } },
            include: {
              batches: {
                where: {
                  quantity: { gt: 0 },
                  expiryDate: { gt: todayUtc },
                  batchNumber: { not: "LEGACY-PERLU-VERIFIKASI" },
                },
                select: { quantity: true },
              },
            },
          }),
          tx.prescriptionItem.groupBy({
            by: ["medicineId"],
            where: {
              medicineId: { in: medicineIds },
              medicalRecord: {
                pharmacyStatus: { in: ["WAITING", "PROCESSING", "READY"] },
                appointment: { status: "COMPLETED" },
                ...(existing ? { id: { not: existing.id } } : {}),
              },
            },
            _sum: { quantity: true },
          }),
        ]);
        const medMap = new Map(medicinesInDb.map((m) => [m.id, m]));
        const reservedMap = new Map(reservedGroups.map((r) => [r.medicineId, r._sum.quantity ?? 0]));

        for (const [medicineId, totalQty] of requestedTotals.entries()) {
          const med = medMap.get(medicineId);
          if (!med) {
            throw new Error(`MEDICINE_NOT_FOUND:${medicineId}`);
          }
          if (!med.isActive) {
            throw new Error(`MEDICINE_INACTIVE:${med.name}`);
          }
          const batchSum = med.batches.reduce((sum, b) => sum + b.quantity, 0);
          const dispensableStock = Math.max(
            0,
            Math.min(med.stock, batchSum) - (reservedMap.get(medicineId) ?? 0),
          );
          if (effectiveCompleted && dispensableStock < totalQty) {
            throw new Error(`INSUFFICIENT_STOCK:${med.name}:${dispensableStock}:${totalQty}`);
          }
        }
      }

      // 3. Upsert Rekam Medis
      const record = await tx.medicalRecord.upsert({
        where: { appointmentId },
        create: {
          appointmentId,
          patientId: appointment.patientId,
          doctorId: doctor.id,
          pharmacyStatus: "WAITING",
          subjective: subjective || null,
          objective: objective || null,
          assessment: assessment || null,
          plan: plan || null,
          bloodPressure: bloodPressure || null,
          bodyTemperature: bodyTemperature ?? null,
          bodyWeight: bodyWeight ?? null,
          pulseRate: pulseRate ?? null,
        },
        update: {
          subjective: subjective || null,
          objective: objective || null,
          assessment: assessment || null,
          plan: plan || null,
          bloodPressure: bloodPressure || null,
          bodyTemperature: bodyTemperature ?? null,
          bodyWeight: bodyWeight ?? null,
          pulseRate: pulseRate ?? null,
        },
      });

      // 4. Update resep obat
      if (prescriptions !== undefined) {
        await tx.prescriptionItem.deleteMany({
          where: { medicalRecordId: record.id },
        });

        if (prescriptions.length > 0) {
          await tx.prescriptionItem.createMany({
            data: prescriptions.map((p) => ({
              medicalRecordId: record.id,
              medicineId: p.medicineId,
              quantity: p.quantity,
              dosageInstructions: p.dosageInstructions,
              notes: p.notes || null,
            })),
          });
        }
      }

      // 5. Update status appointment & riwayat alur pemeriksaan
      const now = new Date();
      if (markCompleted) {
        if (appointment.status !== "COMPLETED") {
          await tx.appointment.update({
            where: { id: appointmentId },
            data: {
              status: "COMPLETED",
              calledAt: appointment.calledAt ?? now,
              checkedInAt: appointment.checkedInAt ?? now,
            },
          });

          const presCount = prescriptionsToValidate.length;
          await tx.appointmentHistory.create({
            data: {
              appointmentId,
              status: "COMPLETED",
              notes: `Pemeriksaan selesai & rekam medis disimpan oleh dr. ${doctor.name}${
                presCount > 0 ? ` (E-Resep ${presCount} obat diteruskan ke Farmasi)` : ""
              }`,
              changedByUserId: doctor.id,
            },
          });
        }
      } else {
        // Jika disimpan sebagai draf dan status masih CONFIRMED, pindahkan ke IN_PROGRESS
        if (appointment.status === "CONFIRMED") {
          await tx.appointment.update({
            where: { id: appointmentId },
            data: {
              status: "IN_PROGRESS",
              calledAt: appointment.calledAt ?? now,
              checkedInAt: appointment.checkedInAt ?? now,
            },
          });

          await tx.appointmentHistory.create({
            data: {
              appointmentId,
              status: "IN_PROGRESS",
              notes: `Pemeriksaan dimulai oleh dr. ${doctor.name}`,
              changedByUserId: doctor.id,
            },
          });
        }
      }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") {
        return { ok: false, message: "Janji temu tidak ditemukan atau akses ditolak." };
      }
      if (error.message.startsWith("INVALID_STATUS:")) {
        const [, status] = error.message.split(":");
        return {
          ok: false,
          message: `Janji temu berstatus ${status} tidak dapat diperiksa atau disimpan rekam medisnya.`,
        };
      }
      if (error.message === "NOT_TODAY") {
        return {
          ok: false,
          message: "Pemeriksaan hanya dapat dimulai atau diselesaikan pada tanggal jadwal hari ini.",
        };
      }
      if (error.message === "PAYMENT_LOCKED") {
        return {
          ok: false,
          message: "Tagihan kunjungan ini sudah dibayar di Kasir. Rekam medis dan resep terkunci permanen.",
        };
      }
      if (error.message === "ASSESSMENT_REQUIRED") {
        return {
          ok: false,
          message: "Diagnosis (Assessment / ICD-10) wajib diisi pada kunjungan yang sudah selesai.",
        };
      }
      if (error.message === "PHARMACY_LOCKED") {
        return {
          ok: false,
          message: "Resep sedang diproses/telah diserahkan oleh farmasi. Hubungi staf farmasi jika memerlukan koreksi.",
        };
      }
      if (error.message.startsWith("INSUFFICIENT_STOCK:")) {
        const [, name, stock, req] = error.message.split(":");
        return {
          ok: false,
          message: `Stok obat "${name}" tidak mencukupi (Tersedia: ${stock}, Diminta: ${req}). Silakan sesuaikan resep.`,
        };
      }
      if (error.message.startsWith("MEDICINE_INACTIVE:")) {
        const [, name] = error.message.split(":");
        return {
          ok: false,
          message: `Obat "${name}" berstatus nonaktif di inventaris dan tidak dapat diresepkan.`,
        };
      }
    }
    return { ok: false, message: "Gagal menyimpan rekam medis. Silakan coba lagi." };
  }

  revalidatePath("/staf/farmasi");
  revalidatePath("/staf/farmasi/obat");
  revalidatePath("/staf/kasir");
  revalidatePath("/pasien/riwayat");
  revalidateDoctorAndQueuePages(appointmentId);
  return {
    ok: true,
    message: markCompleted
      ? "Pemeriksaan selesai. Rekam medis tersimpan dan e-resep berhasil diteruskan ke Farmasi."
      : "Draf rekam medis berhasil disimpan.",
  };
}

export async function updatePatientAlertsAction(
  patientId: string,
  appointmentId: string,
  input: { allergies: string; specialConditions: string },
): Promise<ActionResult> {
  const doctor = await requireRole("DOCTOR");

  const appointment = await db.appointment.findFirst({
    where: {
      id: appointmentId,
      patientId,
      doctorId: doctor.id,
    },
    select: { id: true },
  });

  if (!appointment) {
    return { ok: false, message: "Akses pasien tidak valid." };
  }

  const allergies = input.allergies.trim().slice(0, 500);
  const specialConditions = input.specialConditions.trim().slice(0, 500);

  await db.patient.update({
    where: { id: patientId },
    data: {
      allergies: allergies || null,
      specialConditions: specialConditions || null,
    },
  });

  revalidateDoctorAndQueuePages(appointmentId);
  return { ok: true, message: "Perhatian khusus pasien berhasil disimpan." };
}

export async function updatePatientContactFieldAction(
  patientId: string,
  field: "address" | "phone",
  value: string,
): Promise<ActionResult<{ value: string }>> {
  await requireRole("DOCTOR");

  const trimmed = value.trim();
  if (!trimmed) {
    return {
      ok: false,
      message: field === "address" ? "Alamat tidak boleh kosong." : "No. HP tidak boleh kosong.",
    };
  }

  const sanitized = field === "phone" ? trimmed.slice(0, 20) : trimmed.slice(0, 500);

  const patient = await db.patient.findFirst({
    where: { id: patientId, deletedAt: null },
    select: { id: true },
  });

  if (!patient) {
    return { ok: false, message: "Data pasien tidak ditemukan." };
  }

  await db.patient.update({
    where: { id: patientId },
    data: field === "address" ? { address: sanitized } : { phone: sanitized },
  });

  revalidateDoctorAndQueuePages();
  return {
    ok: true,
    message: field === "address" ? "Alamat pasien berhasil disimpan." : "No. HP pasien berhasil disimpan.",
    data: { value: sanitized },
  };
}
