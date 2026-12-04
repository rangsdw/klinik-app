import "server-only";
import { AppointmentStatus, DrugClass } from "@prisma/client";
import { db } from "@/lib/db";
import { jakartaTodayStr, parseDateOnlyUtc } from "@/lib/date";

const DOCTOR_QUEUE_STATUSES: AppointmentStatus[] = [
  "CONFIRMED",
  "IN_PROGRESS",
  "COMPLETED",
  "NO_SHOW",
];

export type SerializedMedicine = {
  id: string;
  code: string;
  name: string;
  drugClass: DrugClass | null;
  category: string | null;
  dosageForm: string;
  unit: string;
  stock: number;
  minimumStock: number;
  imageUrl?: string | null;
  nearestExpiry?: Date | null;
  price: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export async function getDoctorAppointments(doctorId: string, dateStr?: string) {
  const targetDate = parseDateOnlyUtc(dateStr || jakartaTodayStr());

  const appointments = await db.appointment.findMany({
    where: {
      doctorId,
      appointmentDate: targetDate,
      status: { in: DOCTOR_QUEUE_STATUSES },
    },
    include: {
      patient: {
        select: {
          id: true,
          name: true,
          medicalRecordNumber: true,
          birthDate: true,
          gender: true,
          bloodType: true,
          allergies: true,
          specialConditions: true,
          phone: true,
        },
      },
      medicalRecord: {
        include: {
          payment: {
            select: {
              id: true,
              paidAt: true,
            },
          },
          prescriptions: {
            include: {
              medicine: true,
            },
          },
        },
      },
    },
    orderBy: [{ queueNumber: "asc" }, { startTime: "asc" }],
  });

  // Serialize Decimal objects to plain numbers for Client Components
  return appointments.map((app) => ({
    ...app,
    medicalRecord: app.medicalRecord
      ? {
          ...app.medicalRecord,
          prescriptions: app.medicalRecord.prescriptions.map((p) => ({
            ...p,
            medicine: {
              ...p.medicine,
              price: Number(p.medicine.price),
              minimumStock: p.medicine.minimumStock ?? 10,
            },
          })),
        }
      : null,
  }));
}

export async function getDoctorStats(doctorId: string, dateStr?: string) {
  const targetDate = parseDateOnlyUtc(dateStr || jakartaTodayStr());

  const grouped = await db.appointment.groupBy({
    by: ["status"],
    where: {
      doctorId,
      appointmentDate: targetDate,
      status: { in: DOCTOR_QUEUE_STATUSES },
    },
    _count: { _all: true },
  });

  const countMap = new Map<AppointmentStatus, number>(
    grouped.map((g) => [g.status, g._count._all]),
  );
  const waiting = countMap.get("CONFIRMED") ?? 0;
  const inProgress = countMap.get("IN_PROGRESS") ?? 0;
  const completed = countMap.get("COMPLETED") ?? 0;
  const total = grouped.reduce((sum, g) => sum + g._count._all, 0);

  return { total, waiting, inProgress, completed };
}

export async function getPatientsWithHistory(searchQuery?: string) {
  const trimmed = searchQuery?.trim();
  const whereClause = {
    deletedAt: null,
    ...(trimmed
      ? {
          OR: [
            { name: { contains: trimmed } },
            { medicalRecordNumber: { contains: trimmed } },
            { nik: { contains: trimmed } },
          ],
        }
      : {}),
  };

  const patients = await db.patient.findMany({
    where: whereClause,
    select: {
      id: true,
      name: true,
      medicalRecordNumber: true,
      nik: true,
      birthDate: true,
      gender: true,
      bloodType: true,
      allergies: true,
      specialConditions: true,
      phone: true,
      address: true,
      createdAt: true,
      appointments: {
        include: {
          doctor: { select: { name: true } },
          medicalRecord: {
            include: {
              prescriptions: {
                include: { medicine: true },
              },
            },
          },
        },
        orderBy: { appointmentDate: "desc" },
        take: 15,
      },
    },
    orderBy: { name: "asc" },
    take: trimmed ? 40 : 25,
  });

  // Serialize Decimal objects to plain numbers for Client Components
  return patients.map((patient) => ({
    ...patient,
    appointments: patient.appointments.map((app) => ({
      ...app,
      medicalRecord: app.medicalRecord
        ? {
            ...app.medicalRecord,
            prescriptions: app.medicalRecord.prescriptions.map((p) => ({
              ...p,
              medicine: {
                ...p.medicine,
                price: Number(p.medicine.price),
                minimumStock: p.medicine.minimumStock ?? 10,
              },
            })),
          }
        : null,
    })),
  }));
}

export async function getMedicinesList(excludeMedicalRecordId?: string): Promise<SerializedMedicine[]> {
  const todayUtc = parseDateOnlyUtc(jakartaTodayStr());
  const [medicines, reservedItems] = await Promise.all([
    db.medicine.findMany({
      where: { isActive: true },
      include: {
        batches: {
          where: {
            quantity: { gt: 0 },
            expiryDate: { gt: todayUtc },
            batchNumber: { not: "LEGACY-PERLU-VERIFIKASI" },
          },
          orderBy: { expiryDate: "asc" },
          select: { quantity: true, expiryDate: true },
        },
      },
      orderBy: { name: "asc" },
    }),
    db.prescriptionItem.groupBy({
      by: ["medicineId"],
      where: {
        medicalRecord: {
          pharmacyStatus: { in: ["WAITING", "PROCESSING", "READY"] },
          appointment: { status: "COMPLETED" },
          ...(excludeMedicalRecordId ? { id: { not: excludeMedicalRecordId } } : {}),
        },
      },
      _sum: { quantity: true },
    }),
  ]);

  const reservedMap = new Map(reservedItems.map((r) => [r.medicineId, r._sum.quantity ?? 0]));

  return medicines.map(({ batches, ...m }) => {
    const batchStock = batches.reduce((sum, b) => sum + b.quantity, 0);
    const usable = Math.min(m.stock, batchStock);
    const availableAfterReserved = Math.max(0, usable - (reservedMap.get(m.id) ?? 0));
    return {
      ...m,
      stock: availableAfterReserved,
      nearestExpiry: batches[0]?.expiryDate ?? null,
      price: Number(m.price),
      minimumStock: m.minimumStock ?? 10,
    };
  });
}

export async function getAppointmentForExamination(appointmentId: string, doctorId: string) {
  const appointment = await db.appointment.findFirst({
    where: {
      id: appointmentId,
      doctorId,
    },
    include: {
      patient: {
        select: {
          id: true,
          name: true,
          medicalRecordNumber: true,
          gender: true,
          birthDate: true,
          allergies: true,
          specialConditions: true,
          phone: true,
          appointments: {
            where: {
              id: { not: appointmentId },
              medicalRecord: { isNot: null },
            },
            include: {
              doctor: { select: { name: true } },
              medicalRecord: {
                include: {
                  prescriptions: {
                    include: {
                      medicine: true,
                    },
                  },
                },
              },
            },
            orderBy: { appointmentDate: "desc" },
            take: 5,
          },
        },
      },
      medicalRecord: {
        include: {
          payment: {
            select: {
              id: true,
              paidAt: true,
            },
          },
          prescriptions: {
            include: {
              medicine: true,
            },
          },
        },
      },
    },
  });

  if (!appointment) return null;

  return {
    ...appointment,
    patient: {
      ...appointment.patient,
      appointments: appointment.patient.appointments.map((pastApp) => ({
        ...pastApp,
        medicalRecord: pastApp.medicalRecord
          ? {
              ...pastApp.medicalRecord,
              prescriptions: pastApp.medicalRecord.prescriptions.map((p) => ({
                ...p,
                medicine: {
                  ...p.medicine,
                  price: Number(p.medicine.price),
                  minimumStock: p.medicine.minimumStock ?? 10,
                },
              })),
            }
          : null,
      })),
    },
    medicalRecord: appointment.medicalRecord
      ? {
          ...appointment.medicalRecord,
          prescriptions: appointment.medicalRecord.prescriptions.map((p) => ({
            ...p,
            medicine: {
              ...p.medicine,
              price: Number(p.medicine.price),
              minimumStock: p.medicine.minimumStock ?? 10,
            },
          })),
        }
      : null,
  };
}
