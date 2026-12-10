"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  Plus,
  Minus,
  Trash2,
  Pill,
  Activity,
  Stethoscope,
  ClipboardCheck,
  Clock,
  User,
  Calendar,
  Search,
  History,
  PackageCheck,
  ChevronDown,
  ChevronUp,
  X,
} from "lucide-react";
import { NativeSelect } from "@/components/ui-kit/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { saveSoapRecordAction, updatePatientAlertsAction } from "../actions";
import type { SerializedMedicine } from "../queries";
import { MedicalCertificateMenu } from "./medical-certificate-menu";
import { getMedicineImageUrl } from "@/features/pharmacy/medicine-image";

export type PrescriptionRow = {
  medicineId: string;
  quantity: number;
  dosageInstructions: string;
  notes?: string;
};

type Props = {
  doctorId: string;
  defaultTab?: "soap" | "prescription";
  appointment: {
    id: string;
    status?: string;
    queueNumber: number | null;
    startTime: string;
    endTime: string;
    appointmentDate: Date;
    chiefComplaint: string | null;
    patient: {
      id: string;
      name: string;
      medicalRecordNumber: string;
      gender: string;
      birthDate: Date;
      allergies: string | null;
      specialConditions: string | null;
      phone: string | null;
      appointments?: {
        id: string;
        appointmentDate: Date;
        startTime: string;
        endTime: string;
        doctor: { name: string };
        medicalRecord: {
          id: string;
          subjective: string | null;
          objective: string | null;
          assessment: string | null;
          plan: string | null;
          bloodPressure: string | null;
          bodyTemperature: number | null;
          bodyWeight: number | null;
          pulseRate: number | null;
          createdAt: Date;
          pharmacyStatus?: string | null;
          prescriptions: {
            id: string;
            quantity: number;
            dosageInstructions: string;
            notes: string | null;
            medicine: SerializedMedicine;
          }[];
        } | null;
      }[];
    };
    medicalRecord?: {
      id?: string;
      pharmacyStatus?: "WAITING" | "PROCESSING" | "READY" | "DISPENSED" | null;
      payment?: { id: string; paidAt?: Date } | null;
      pharmacyReceivedAt?: Date | null;
      pharmacyReadyAt?: Date | null;
      pharmacyDispensedAt?: Date | null;
      subjective: string | null;
      objective: string | null;
      assessment: string | null;
      plan: string | null;
      bloodPressure: string | null;
      bodyTemperature: number | null;
      bodyWeight: number | null;
      pulseRate: number | null;
      prescriptions?: {
        medicineId: string;
        quantity: number;
        dosageInstructions: string;
        notes: string | null;
      }[];
    } | null;
  };
  availableMedicines: SerializedMedicine[];
};

const COMMON_DOSAGES = [
  "3x1 sehari sesudah makan",
  "2x1 sehari sesudah makan",
  "1x1 sehari malam hari",
  "1x1 sehari pagi hari",
  "Bila perlu / demam (maks 3x sehari)",
];

const COMMON_NOTES = [
  "Habiskan (antibiotik)",
  "Bila nyeri / demam saja",
  "Sebelum makan",
  "Sesudah makan",
  "Kocok dahulu sebelum diminum",
];

export function ExaminationForm({
  doctorId,
  defaultTab = "soap",
  appointment,
  availableMedicines,
}: Props) {
  const router = useRouter();
  const rec = appointment.medicalRecord;
  const [activeTab, setActiveTab] = useState<string>(defaultTab);

  // SOAP State
  const [subjective, setSubjective] = useState(rec?.subjective || appointment.chiefComplaint || "");
  const [objective, setObjective] = useState(rec?.objective || "");
  const [assessment, setAssessment] = useState(rec?.assessment || "");
  const [plan, setPlan] = useState(rec?.plan || "");

  // Vitals State
  const [bloodPressure, setBloodPressure] = useState(rec?.bloodPressure || "");
  const [bodyTemperature, setBodyTemperature] = useState<string>(
    rec?.bodyTemperature != null ? String(rec.bodyTemperature) : "",
  );
  const [bodyWeight, setBodyWeight] = useState<string>(
    rec?.bodyWeight != null ? String(rec.bodyWeight) : "",
  );
  const [pulseRate, setPulseRate] = useState<string>(
    rec?.pulseRate != null ? String(rec.pulseRate) : "",
  );

  // E-Resep State
  const [prescriptions, setPrescriptions] = useState<PrescriptionRow[]>(
    rec?.prescriptions?.map((p) => ({
      medicineId: p.medicineId,
      quantity: p.quantity,
      dosageInstructions: p.dosageInstructions,
      notes: p.notes || undefined,
    })) || [],
  );

  const [markCompleted, setMarkCompleted] = useState(true);
  const [loading, setLoading] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [showPastHistory, setShowPastHistory] = useState(false);
  const [expandedPastVisitId, setExpandedPastVisitId] = useState<string | null>(null);

type AlertCategory = "Alergi" | "Riwayat Penyakit" | "Kondisi Khusus" | "Lainnya";
type AlertItem = { category: AlertCategory; text: string };

const ALERT_CATEGORIES: AlertCategory[] = [
  "Alergi",
  "Riwayat Penyakit",
  "Kondisi Khusus",
  "Lainnya",
];

function parseAlertItems(allergiesRaw?: string | null, conditionsRaw?: string | null): AlertItem[] {
  const items: AlertItem[] = [];
  if (allergiesRaw && allergiesRaw.trim()) {
    for (const part of allergiesRaw.split(/[,;\n]+/)) {
      const text = part.trim();
      if (text) items.push({ category: "Alergi", text });
    }
  }
  if (conditionsRaw && conditionsRaw.trim()) {
    for (const line of conditionsRaw.split(/\n+/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const matchedCat = ALERT_CATEGORIES.find(
        (cat) => cat !== "Alergi" && trimmed.startsWith(`${cat}: `),
      );
      if (matchedCat) {
        const text = trimmed.slice(matchedCat.length + 2).trim();
        if (text) items.push({ category: matchedCat, text });
      } else {
        items.push({ category: "Kondisi Khusus", text: trimmed });
      }
    }
  }
  return items;
}

function serializeAlertItems(items: AlertItem[]) {
  const allergies = items
    .filter((i) => i.category === "Alergi")
    .map((i) => i.text.trim())
    .filter(Boolean)
    .join(", ");
  const specialConditions = items
    .filter((i) => i.category !== "Alergi")
    .map((i) => `${i.category}: ${i.text.trim()}`)
    .filter(Boolean)
    .join("\n");
  return { allergies, specialConditions };
}

  const [alertItems, setAlertItems] = useState<AlertItem[]>(() =>
    parseAlertItems(appointment.patient.allergies, appointment.patient.specialConditions),
  );
  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const [newAlertCategory, setNewAlertCategory] = useState<AlertCategory>("Alergi");
  const [newAlertText, setNewAlertText] = useState("");
  const [savingAlerts, setSavingAlerts] = useState(false);

  function openAlertModal() {
    setNewAlertCategory("Alergi");
    setNewAlertText("");
    setAlertModalOpen(true);
  }

  async function persistAlertItems(nextItems: AlertItem[], successMessage: string) {
    setSavingAlerts(true);
    try {
      const payload = serializeAlertItems(nextItems);
      const res = await updatePatientAlertsAction(appointment.patient.id, appointment.id, payload);
      if (!res.ok) {
        toast.error(res.message || "Gagal menyimpan perhatian khusus.");
        return false;
      }
      setAlertItems(nextItems);
      toast.success(successMessage);
      router.refresh();
      return true;
    } catch {
      toast.error("Terjadi kendala saat menyimpan perhatian khusus.");
      return false;
    } finally {
      setSavingAlerts(false);
    }
  }

  async function handleAddAlertItem(e: React.FormEvent) {
    e.preventDefault();
    const text = newAlertText.trim();
    if (!text) return;

    const nextItems = [...alertItems, { category: newAlertCategory, text }];
    const ok = await persistAlertItems(nextItems, "Perhatian khusus ditambahkan.");
    if (ok) {
      setAlertModalOpen(false);
      setNewAlertText("");
    }
  }

  async function handleRemoveAlertItem(index: number) {
    const nextItems = alertItems.filter((_, idx) => idx !== index);
    await persistAlertItems(nextItems, "Perhatian khusus dihapus.");
  }

  const pharmacyStatus = rec?.pharmacyStatus;
  const isPharmacyLocked = Boolean(pharmacyStatus && pharmacyStatus !== "WAITING");
  const isPaidLocked = Boolean(rec?.payment);
  const isLocked = isPharmacyLocked || isPaidLocked;
  const isCompletedVisit = appointment.status === "COMPLETED";
  const pastAppointments = appointment.patient.appointments || [];

  function clearActiveExam() {
    try {
      localStorage.removeItem("active_exam");
      window.dispatchEvent(new Event("active_exam_changed"));
    } catch { }
  }

  const patientAllergies = alertItems
    .filter((i) => i.category === "Alergi")
    .map((i) => i.text)
    .join(", ")
    .toLowerCase();
  function checkAllergyRisk(medName: string) {
    if (!patientAllergies.trim()) return false;
    const keywords = patientAllergies
      .split(/[,;\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.length >= 3);
    const lowerName = medName.toLowerCase();
    return keywords.some((kw) => lowerName.includes(kw));
  }

  // Set active exam in localStorage for sidebar indication and restore draft
  useEffect(() => {
    try {
      if (isCompletedVisit || isLocked) {
        const raw = localStorage.getItem("active_exam");
        if (raw) {
          const parsed = JSON.parse(raw) as { id?: string };
          if (parsed?.id === appointment.id) {
            localStorage.removeItem("active_exam");
            window.dispatchEvent(new Event("active_exam_changed"));
          }
        }
      } else {
        localStorage.setItem(
          "active_exam",
          JSON.stringify({
            id: appointment.id,
            doctorId,
            patientName: appointment.patient.name,
            queueNumber: appointment.queueNumber,
          }),
        );
        window.dispatchEvent(new Event("active_exam_changed"));
      }
    } catch { }

    try {
      if (isLocked) {
        localStorage.removeItem(`draft_exam_${appointment.id}`);
      } else {
        const savedDraft = localStorage.getItem(`draft_exam_${appointment.id}`);
        if (savedDraft) {
          const d = JSON.parse(savedDraft);
          if (d.subjective !== undefined) setSubjective(d.subjective);
          if (d.objective !== undefined) setObjective(d.objective);
          if (d.assessment !== undefined) setAssessment(d.assessment);
          if (d.plan !== undefined) setPlan(d.plan);
          if (d.bloodPressure !== undefined) setBloodPressure(d.bloodPressure);
          if (d.bodyTemperature !== undefined) setBodyTemperature(d.bodyTemperature);
          if (d.bodyWeight !== undefined) setBodyWeight(d.bodyWeight);
          if (d.pulseRate !== undefined) setPulseRate(d.pulseRate);
          if (d.prescriptions !== undefined) setPrescriptions(d.prescriptions);
          setDraftRestored(true);
        }
      }
    } catch { }
  }, [appointment.id, appointment.patient.name, appointment.queueNumber, doctorId, isCompletedVisit, isLocked]);

  // Autosave draft whenever fields change (abaikan bila resep sudah dikunci)
  useEffect(() => {
    if (isLocked) return;
    try {
      const draftData = {
        subjective,
        objective,
        assessment,
        plan,
        bloodPressure,
        bodyTemperature,
        bodyWeight,
        pulseRate,
        prescriptions,
      };
      localStorage.setItem(`draft_exam_${appointment.id}`, JSON.stringify(draftData));
    } catch { }
  }, [
    appointment.id,
    isLocked,
    subjective,
    objective,
    assessment,
    plan,
    bloodPressure,
    bodyTemperature,
    bodyWeight,
    pulseRate,
    prescriptions,
  ]);

  const [medicineSearch, setMedicineSearch] = useState("");

  const filteredMedicines = availableMedicines.filter((m) => {
    if (!medicineSearch.trim()) return true;
    const q = medicineSearch.toLowerCase();
    return (
      m.name.toLowerCase().includes(q) ||
      m.code.toLowerCase().includes(q) ||
      (m.category && m.category.toLowerCase().includes(q)) ||
      m.dosageForm.toLowerCase().includes(q)
    );
  });

  function handleAddMedicine(med: SerializedMedicine) {
    if (isLocked) {
      toast.error(
        isPaidLocked
          ? "Tagihan kunjungan ini sudah dibayar dan rekam medis terkunci."
          : "Resep telah diproses farmasi dan terkunci.",
      );
      return;
    }
    if (med.stock <= 0) {
      toast.error(`Stok ${med.name} saat ini kosong.`);
      return;
    }
    const existingIdx = prescriptions.findIndex((p) => p.medicineId === med.id);
    if (existingIdx >= 0) {
      if (prescriptions[existingIdx].quantity >= med.stock) {
        toast.warning(`Jumlah telah mencapai stok maksimum yang tersedia (${med.stock} ${med.unit}).`);
        return;
      }
      updatePrescriptionRow(existingIdx, "quantity", prescriptions[existingIdx].quantity + 1);
      toast.success(`Jumlah ${med.name} ditambah (x${prescriptions[existingIdx].quantity + 1}).`);
    } else {
      setPrescriptions((prev) => [
        ...prev,
        {
          medicineId: med.id,
          quantity: 1,
          dosageInstructions: "3x1 sehari sesudah makan",
          notes: "",
        },
      ]);
      toast.success(`${med.name} ditambahkan.`);
    }
  }

  function removePrescriptionRow(index: number) {
    if (isLocked) return;
    setPrescriptions((prev) => prev.filter((_, i) => i !== index));
  }

  function updatePrescriptionRow<K extends keyof PrescriptionRow>(
    index: number,
    field: K,
    value: PrescriptionRow[K],
  ) {
    if (isLocked) return;
    setPrescriptions((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isLocked) {
      toast.error(
        isPaidLocked
          ? "Tagihan kunjungan ini sudah dibayar di Kasir. Rekam medis dan resep tidak dapat diubah."
          : "Resep sedang diproses/telah diserahkan farmasi dan tidak dapat diubah.",
      );
      return;
    }

    // Validasi alur: diagnosis (assessment) wajib diisi jika menyelesaikan sesi pemeriksaan
    if (markCompleted && (!assessment || !assessment.trim())) {
      toast.error("Diagnosis (Assessment / ICD-10) wajib diisi sebelum menyelesaikan pemeriksaan pasien.");
      setActiveTab("soap");
      return;
    }

    // Validasi resep: jika ada obat yang ditambahkan, aturan pakai wajib terisi
    if (prescriptions.length > 0) {
      for (const p of prescriptions) {
        const med = availableMedicines.find((m) => m.id === p.medicineId);
        if (!p.dosageInstructions.trim()) {
          toast.error(`Aturan pakai untuk ${med?.name || "obat"} belum diisi.`);
          setActiveTab("prescription");
          return;
        }
        if (p.quantity <= 0) {
          toast.error(`Jumlah untuk ${med?.name || "obat"} minimal 1.`);
          setActiveTab("prescription");
          return;
        }
      }
    }

    setLoading(true);
    try {
      const res = await saveSoapRecordAction({
        appointmentId: appointment.id,
        subjective,
        objective,
        assessment,
        plan,
        bloodPressure,
        bodyTemperature: bodyTemperature ? parseFloat(bodyTemperature) : null,
        bodyWeight: bodyWeight ? parseFloat(bodyWeight) : null,
        pulseRate: pulseRate ? parseInt(pulseRate, 10) : null,
        prescriptions,
        markCompleted,
      });

      if (!res.ok) {
        toast.error(res.message || "Gagal menyimpan rekam medis.");
        return;
      }

      try {
        localStorage.removeItem(`draft_exam_${appointment.id}`);
        localStorage.removeItem("active_exam");
        window.dispatchEvent(new Event("active_exam_changed"));
      } catch { }

      toast.success("Rekam medis & e-resep berhasil disimpan!");
      router.push("/dokter");
      router.refresh();
    } catch {
      toast.error("Terjadi kendala saat menyimpan data.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Navigation */}
      <div className="flex items-center justify-between border-b border-line pb-4">
        <Button variant="ghost" size="sm" asChild className="gap-2 text-ink-soft hover:text-ink-strong">
          <Link href="/dokter" onClick={clearActiveExam}>
            <ArrowLeft className="size-4" />
            <span>Kembali ke Daftar Antrean</span>
          </Link>
        </Button>

        <div className="flex items-center gap-2">
          {draftRestored && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                try {
                  localStorage.removeItem(`draft_exam_${appointment.id}`);
                } catch { }
                toast.info("Draf direset ke data awal server.");
                window.location.reload();
              }}
              className="text-xs text-ink-muted hover:text-danger h-8"
            >
              Reset Draf
            </Button>
          )}
          {(appointment.status === "IN_PROGRESS" || appointment.status === "COMPLETED") && (
            <MedicalCertificateMenu
              appointmentId={appointment.id}
              patientName={appointment.patient.name}
              defaultReason={assessment || appointment.chiefComplaint}
            />
          )}
          <Badge variant="outline" className="border-primary-200 bg-primary-50 text-primary-800 font-medium">
            Halaman Pemeriksaan Dokter
          </Badge>
        </div>
      </div>

      {/* Lock Warning Banner */}
      {isLocked && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-4 text-xs text-blue-900 flex items-start gap-3">
          <PackageCheck className="size-5 text-blue-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h4 className="font-bold text-blue-900">
              {isPaidLocked
                ? "KUNJUNGAN SUDAH DIBAYAR LUNAS DI KASIR"
                : `STATUS RESEP DI FARMASI: ${pharmacyStatus === "PROCESSING" ? "SEDANG DIRACIK" : pharmacyStatus === "READY" ? "SIAP DISERAHKAN" : "OBAT SELESAI DISERAHKAN"}`}
            </h4>
            <p>
              {isPaidLocked
                ? "Tagihan untuk kunjungan ini telah dilunasi di Kasir. Catatan rekam medis dan e-resep dikunci permanen agar tagihan dan kuitansi tetap konsisten."
                : "Resep ini sedang diproses atau telah diserahkan oleh staf farmasi. Pengubahan resep dan catatan rekam medis dikunci untuk mencegah inkonsistensi stok dan etiket obat."}
            </p>
          </div>
        </div>
      )}

      {/* Patient Information Card */}
      <Card className="border-line bg-surface">
        <CardContent className="p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex size-12 shrink-0 flex-col items-center justify-center rounded-xl bg-primary-50 font-bold text-primary-800 border border-primary-200">
                <span className="text-[10px] font-medium leading-none text-primary-600">No</span>
                <span className="text-xl leading-tight">{appointment.queueNumber ?? "-"}</span>
              </div>

              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-ink-strong">{appointment.patient.name}</h2>
                  <span className="font-mono text-xs text-primary-700 bg-paper px-2.5 py-0.5 rounded border border-line">
                    No. RM: {appointment.patient.medicalRecordNumber}
                  </span>
                  <Badge variant="outline" className="text-xs">
                    {appointment.patient.gender === "MALE" ? "Laki-laki" : "Perempuan"}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-soft">
                  <span className="flex items-center gap-1">
                    <Clock className="size-3.5 text-ink-muted" />
                    Jadwal: {appointment.startTime} - {appointment.endTime} WIB
                  </span>
                  <span>·</span>
                  <span className="flex items-center gap-1">
                    <Calendar className="size-3.5 text-ink-muted" />
                    {new Date(appointment.appointmentDate).toLocaleDateString("id-ID", {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                  </span>
                  {appointment.patient.phone && (
                    <>
                      <span>·</span>
                      <span className="flex items-center gap-1">
                        <User className="size-3.5 text-ink-muted" />
                        {appointment.patient.phone}
                      </span>
                    </>
                  )}
                </div>

                {appointment.chiefComplaint && (
                  <p className="text-xs text-ink-soft pt-1">
                    <span className="font-semibold text-ink-strong">Keluhan Utama:</span>{" "}
                    {appointment.chiefComplaint}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Perhatian Khusus */}
          {alertItems.length > 0 ? (
            <div className="mt-4 flex items-start justify-between gap-4 rounded-2xl border border-red-200/80 bg-gradient-to-r from-red-50/90 via-red-50/40 to-white px-4 py-3.5 shadow-xs">
              <div className="flex min-w-0 flex-1 items-start gap-3.5">
                <div className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl border border-red-100 bg-white text-red-600 shadow-xs">
                  <AlertTriangle className="size-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink-strong">Perhatian Khusus</p>
                  <ul className="mt-1.5 space-y-1">
                    {alertItems.map((item, idx) => (
                      <li
                        key={`${item.category}-${item.text}-${idx}`}
                        className="text-xs text-ink-soft break-words"
                      >
                        <span className="font-medium text-red-800">{item.category}:</span>{" "}
                        {item.text}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={openAlertModal}
                title="Tambah Perhatian Khusus"
                className="size-9 shrink-0 rounded-xl border-red-200 bg-white text-red-700 hover:bg-red-50 hover:text-red-800"
              >
                <Plus className="size-4" />
              </Button>
            </div>
          ) : (
            <div className="mt-3 flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={openAlertModal}
                title="Tambah Perhatian Khusus"
                className="size-9 rounded-xl border-line bg-surface text-ink-soft hover:border-red-200 hover:bg-red-50/60 hover:text-red-700"
              >
                <Plus className="size-4" />
              </Button>
            </div>
          )}

          {/* Dialog Tambah Perhatian Khusus */}
          <Dialog open={alertModalOpen} onOpenChange={setAlertModalOpen}>
            <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="text-base">Perhatian Khusus</DialogTitle>
                <DialogDescription className="text-xs">
                  Kelola daftar catatan penting atau tambahkan perhatian khusus baru untuk pasien.
                </DialogDescription>
              </DialogHeader>

              {alertItems.length > 0 && (
                <div className="space-y-2 rounded-xl border border-line bg-paper/60 p-3">
                  <p className="text-xs font-semibold text-ink-strong">Daftar Saat Ini</p>
                  <ul className="space-y-1.5">
                    {alertItems.map((item, idx) => (
                      <li
                        key={`modal-${item.category}-${item.text}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs"
                      >
                        <span className="break-words text-ink-soft">
                          <span className="font-semibold text-red-800">{item.category}:</span>{" "}
                          {item.text}
                        </span>
                        <button
                          type="button"
                          disabled={savingAlerts}
                          onClick={() => handleRemoveAlertItem(idx)}
                          title="Hapus item"
                          className="shrink-0 rounded-md p-1 text-ink-muted transition-colors hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
                        >
                          <X className="size-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <form onSubmit={handleAddAlertItem} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="alert-category" className="text-xs font-medium">
                    Kategori
                  </Label>
                  <NativeSelect
                    id="alert-category"
                    value={newAlertCategory}
                    onChange={(e) => setNewAlertCategory(e.target.value as AlertCategory)}
                  >
                    {ALERT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="alert-text" className="text-xs font-medium">
                    Keterangan
                  </Label>
                  <Input
                    id="alert-text"
                    required
                    value={newAlertText}
                    onChange={(e) => setNewAlertText(e.target.value)}
                    placeholder={
                      newAlertCategory === "Alergi"
                        ? "Contoh: Amoksisilin, Ibuprofen, Udang..."
                        : newAlertCategory === "Riwayat Penyakit"
                          ? "Contoh: Hipertensi, Asma, Diabetes..."
                          : newAlertCategory === "Kondisi Khusus"
                            ? "Contoh: Ibu hamil trimester 2, Gangguan ginjal..."
                            : "Tuliskan catatan perhatian khusus..."
                    }
                  />
                </div>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAlertModalOpen(false)}
                    disabled={savingAlerts}
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    disabled={savingAlerts || !newAlertText.trim()}
                    className="bg-primary-700 hover:bg-primary-800 text-surface"
                  >
                    {savingAlerts ? "Menyimpan..." : "Tambahkan"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>

      {/* Riwayat Kunjungan */}
      {pastAppointments.length > 0 && (
        <div className="rounded-xl border border-line bg-surface px-4 py-2.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="size-4 text-primary-700" />
              <h3 className="text-sm font-semibold text-ink-strong">Riwayat Kunjungan</h3>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowPastHistory(!showPastHistory)}
              className="h-7 gap-1 px-2 text-xs text-primary-700 hover:bg-primary-50"
            >
              <span>{showPastHistory ? "Tutup" : "Lihat Riwayat"}</span>
              {showPastHistory ? (
                <ChevronUp className="size-3.5" />
              ) : (
                <ChevronDown className="size-3.5" />
              )}
            </Button>
          </div>

          <div
            className={`grid transition-all duration-300 ease-out ${
              showPastHistory ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
            }`}
          >
            <div className="overflow-hidden">
              <div className="mt-2.5 space-y-2 border-t border-line pt-2.5">
                {pastAppointments.map((past) => {
                  const pastRec = past.medicalRecord;
                  if (!pastRec) return null;
                  const isDetailOpen = expandedPastVisitId === past.id;
                  const hasPastVitals =
                    pastRec.bloodPressure ||
                    pastRec.bodyTemperature != null ||
                    pastRec.bodyWeight != null ||
                    pastRec.pulseRate != null;

                  return (
                    <div
                      key={past.id}
                      className="rounded-lg border border-line bg-paper/50 px-3 py-2 text-xs transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-ink-strong">
                          {new Date(past.appointmentDate).toLocaleDateString("id-ID", {
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                          })}{" "}
                          · {past.doctor.name}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setExpandedPastVisitId(isDetailOpen ? null : past.id)
                          }
                          className="h-7 gap-1 px-2.5 text-[11px]"
                        >
                          <span>{isDetailOpen ? "Tutup Detail" : "Detail"}</span>
                          <ChevronDown
                            className={`size-3 transition-transform duration-300 ${
                              isDetailOpen ? "rotate-180" : ""
                            }`}
                          />
                        </Button>
                      </div>

                      <div
                        className={`grid transition-all duration-300 ease-out ${
                          isDetailOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                        }`}
                      >
                        <div className="overflow-hidden">
                          <div className="mt-2.5 space-y-2.5 border-t border-line pt-2.5">
                            {hasPastVitals && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-ink-strong">Vital:</span>
                                {pastRec.bloodPressure && (
                                  <span className="rounded bg-surface px-2 py-0.5 border border-line text-[11px] text-ink-soft">
                                    TD: {pastRec.bloodPressure} mmHg
                                  </span>
                                )}
                                {pastRec.bodyTemperature != null && (
                                  <span className="rounded bg-surface px-2 py-0.5 border border-line text-[11px] text-ink-soft">
                                    Suhu: {pastRec.bodyTemperature}°C
                                  </span>
                                )}
                                {pastRec.bodyWeight != null && (
                                  <span className="rounded bg-surface px-2 py-0.5 border border-line text-[11px] text-ink-soft">
                                    BB: {pastRec.bodyWeight} kg
                                  </span>
                                )}
                                {pastRec.pulseRate != null && (
                                  <span className="rounded bg-surface px-2 py-0.5 border border-line text-[11px] text-ink-soft">
                                    Nadi: {pastRec.pulseRate} bpm
                                  </span>
                                )}
                              </div>
                            )}

                            <div className="grid gap-2 sm:grid-cols-2">
                              <div className="rounded-lg border border-line bg-surface p-2">
                                <span className="font-bold text-primary-800">S — Subjective</span>
                                <p className="mt-0.5 text-ink-soft whitespace-pre-wrap">
                                  {pastRec.subjective || "-"}
                                </p>
                              </div>
                              <div className="rounded-lg border border-line bg-surface p-2">
                                <span className="font-bold text-primary-800">O — Objective</span>
                                <p className="mt-0.5 text-ink-soft whitespace-pre-wrap">
                                  {pastRec.objective || "-"}
                                </p>
                              </div>
                              <div className="rounded-lg border border-line bg-surface p-2">
                                <span className="font-bold text-primary-800">A — Assessment</span>
                                <p className="mt-0.5 font-medium text-ink-strong whitespace-pre-wrap">
                                  {pastRec.assessment || "-"}
                                </p>
                              </div>
                              <div className="rounded-lg border border-line bg-surface p-2">
                                <span className="font-bold text-primary-800">P — Plan</span>
                                <p className="mt-0.5 text-ink-soft whitespace-pre-wrap">
                                  {pastRec.plan || "-"}
                                </p>
                              </div>
                            </div>

                            {pastRec.prescriptions && pastRec.prescriptions.length > 0 && (
                              <div className="pt-1.5">
                                <p className="mb-2 font-semibold text-ink-strong">
                                  Obat yang Diberikan:
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  {pastRec.prescriptions.map((pr) => (
                                    <span
                                      key={pr.id}
                                      className="rounded-lg bg-surface px-2.5 py-1 border border-line text-[11px] text-ink-soft"
                                    >
                                      <span className="font-semibold text-ink-strong">
                                        {pr.medicine.name}
                                      </span>{" "}
                                      (x{pr.quantity} {pr.medicine.unit}) · {pr.dosageInstructions}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Form: SOAP & E-Resep */}
      <form onSubmit={handleSubmit} className="space-y-6">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-2 bg-paper border border-line h-11">
            <TabsTrigger
              value="soap"
              className="flex items-center gap-2 text-xs sm:text-sm font-medium transition-all duration-300"
            >
              <Stethoscope className="size-4 text-primary-700" />
              1. Pemeriksaan Fisik &amp; SOAP
            </TabsTrigger>
            <TabsTrigger
              value="prescription"
              className="flex items-center gap-2 text-xs sm:text-sm font-medium transition-all duration-300"
            >
              <Pill className="size-4 text-primary-700" />
              2. Pembuatan E-Resep
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: FORM SOAP & VITAL SIGNS */}
          <TabsContent
            value="soap"
            className="space-y-6 pt-4 data-[state=active]:animate-in data-[state=active]:fade-in-50 data-[state=active]:slide-in-from-left-4 duration-300 ease-out focus-visible:outline-none"
          >
            {/* Vital Pasien */}
            <Card className="border-line bg-surface">
              <CardHeader className="border-b border-line pb-3">
                <CardTitle className="text-sm font-semibold text-ink-strong flex items-center gap-2">
                  <Activity className="size-4 text-primary-600" />
                  <span>Vital Pasien</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="bp" className="text-xs font-medium text-ink-soft">
                      Tensi Darah (mmHg)
                    </Label>
                    <Input
                      id="bp"
                      placeholder="e.g. 120/80"
                      value={bloodPressure}
                      onChange={(e) => setBloodPressure(e.target.value)}
                      className="bg-surface h-10 text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="temp" className="text-xs font-medium text-ink-soft">
                      Suhu Tubuh (°C)
                    </Label>
                    <Input
                      id="temp"
                      type="number"
                      step="0.1"
                      placeholder="e.g. 36.5"
                      value={bodyTemperature}
                      onChange={(e) => setBodyTemperature(e.target.value)}
                      className="bg-surface h-10 text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="weight" className="text-xs font-medium text-ink-soft">
                      Berat Badan (kg)
                    </Label>
                    <Input
                      id="weight"
                      type="number"
                      step="0.1"
                      placeholder="e.g. 65"
                      value={bodyWeight}
                      onChange={(e) => setBodyWeight(e.target.value)}
                      className="bg-surface h-10 text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pulse" className="text-xs font-medium text-ink-soft">
                      Denyut Nadi (bpm)
                    </Label>
                    <Input
                      id="pulse"
                      type="number"
                      placeholder="e.g. 80"
                      value={pulseRate}
                      onChange={(e) => setPulseRate(e.target.value)}
                      className="bg-surface h-10 text-sm"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Kolom Medis SOAP */}
            <Card className="border-line bg-surface">
              <CardHeader className="border-b border-line pb-3">
                <CardTitle className="text-sm font-semibold text-ink-strong">
                  Format Rekam Medis SOAP
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-4">
                {/* S - Subjective */}
                <div className="space-y-1.5">
                  <Label htmlFor="subjective" className="font-semibold text-ink-strong text-xs">
                    S — Subjective
                  </Label>
                  <Textarea
                    id="subjective"
                    rows={3}
                    placeholder="Keluhan utama pasien, onset, kronologis gejala..."
                    value={subjective}
                    onChange={(e) => setSubjective(e.target.value)}
                  />
                </div>

                {/* O - Objective */}
                <div className="space-y-1.5">
                  <Label htmlFor="objective" className="font-semibold text-ink-strong text-xs">
                    O — Objective
                  </Label>
                  <Textarea
                    id="objective"
                    rows={3}
                    placeholder="Hasil inspeksi, palpasi, perkusi, auskultasi, pemeriksaan fisik..."
                    value={objective}
                    onChange={(e) => setObjective(e.target.value)}
                  />
                </div>

                {/* A - Assessment */}
                <div className="space-y-1.5">
                  <Label htmlFor="assessment" className="font-semibold text-ink-strong text-xs">
                    A — Assessment
                  </Label>
                  <Textarea
                    id="assessment"
                    rows={2}
                    placeholder="Diagnosis kerja / kode ICD-10..."
                    value={assessment}
                    onChange={(e) => setAssessment(e.target.value)}
                  />
                </div>

                {/* P - Plan */}
                <div className="space-y-1.5">
                  <Label htmlFor="plan" className="font-semibold text-ink-strong text-xs">
                    P — Plan
                  </Label>
                  <Textarea
                    id="plan"
                    rows={3}
                    placeholder="Tindakan medis yang dilakukan, anjuran non-farmakologis, edukasi pasien..."
                    value={plan}
                    onChange={(e) => setPlan(e.target.value)}
                  />
                </div>
              </CardContent>
            </Card>

            <div className="flex justify-end pt-2">
              <Button
                type="button"
                onClick={() => {
                  setActiveTab("prescription");
                  window.scrollTo({ top: 260, behavior: "smooth" });
                }}
                className="group relative gap-2.5 bg-primary-700 hover:bg-primary-800 text-surface text-sm font-medium px-5 py-2.5 rounded-xl shadow-xs hover:shadow-md active:scale-95 transition-all duration-300"
              >
                <span>Lanjut ke Pembuatan E-Resep</span>
                <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-1.5" />
              </Button>
            </div>
          </TabsContent>

          {/* TAB 2: PEMBUATAN E-RESEP (2-CARD DUAL MASTER-DETAIL VIEW) */}
          <TabsContent
            value="prescription"
            className="space-y-4 pt-4 data-[state=active]:animate-in data-[state=active]:fade-in-50 data-[state=active]:slide-in-from-right-4 duration-300 ease-out focus-visible:outline-none"
          >
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
              {/* CARD 1: LIST OBAT BESERTA SEARCH BAR */}
              <Card className="border-line bg-surface lg:col-span-5 shadow-xs">
                <CardHeader className="border-b border-line pb-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-semibold text-ink-strong flex items-center gap-2">
                      <Pill className="size-4 text-primary-700" />
                      <span>Katalog Obat Apotek</span>
                    </CardTitle>
                    <Badge variant="outline" className="text-[10px]">
                      {filteredMedicines.length} Obat
                    </Badge>
                  </div>

                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-ink-muted" />
                    <Input
                      placeholder="Cari nama atau sediaan obat..."
                      value={medicineSearch}
                      onChange={(e) => setMedicineSearch(e.target.value)}
                      className="pl-8 bg-paper/60 h-9 text-xs"
                    />
                  </div>
                </CardHeader>

                <CardContent className="p-3">
                  <div className="max-h-[540px] overflow-y-auto space-y-2 pr-1">
                    {filteredMedicines.length === 0 ? (
                      <div className="py-12 text-center text-xs text-ink-muted">
                        Tidak ada obat yang cocok dengan pencarian.
                      </div>
                    ) : (
                      filteredMedicines.map((med) => {
                        const isAdded = prescriptions.some((p) => p.medicineId === med.id);
                        const isOutOfStock = med.stock <= 0;
                        const isLowStock = med.stock > 0 && med.stock <= (med.minimumStock || 10);
                        const isAllergyRisk = checkAllergyRisk(med.name);
                        const imageUrl = getMedicineImageUrl(med.code, med.name, med.imageUrl);

                        return (
                          <div
                            key={med.id}
                            className={`flex items-center justify-between gap-2.5 rounded-xl p-3 border transition-all ${
                              isAllergyRisk
                                ? "border-danger/40 bg-danger-soft/20"
                                : isAdded
                                ? "border-primary-300 bg-primary-50/50"
                                : "border-line bg-surface hover:border-line-strong hover:bg-paper/40"
                            }`}
                          >
                            {imageUrl && (
                              <div className="size-10 shrink-0 rounded-lg border border-line bg-paper/70 p-1 flex items-center justify-center overflow-hidden">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={imageUrl}
                                  alt={med.name}
                                  className="max-h-full max-w-full object-contain"
                                />
                              </div>
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <h4 className="font-semibold text-ink-strong text-xs truncate">
                                  {med.name}
                                </h4>
                                {isAllergyRisk && (
                                  <Badge className="bg-danger-soft text-danger-ink border border-danger/30 text-[9px] px-1.5 py-0">
                                    ⚠️ Risiko Alergi
                                  </Badge>
                                )}
                                {isAdded && (
                                  <Badge className="bg-primary-100 text-primary-800 text-[9px] px-1.5 py-0 border-0">
                                    Dipilih
                                  </Badge>
                                )}
                              </div>

                              <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                                <span>{med.dosageForm}</span>
                                <span>·</span>
                                <span>Rp {med.price.toLocaleString("id-ID")}</span>
                                <span>·</span>
                                <span
                                  className={
                                    isOutOfStock
                                      ? "text-danger-ink font-semibold"
                                      : isLowStock
                                      ? "text-warning-ink font-semibold"
                                      : "text-success-ink font-medium"
                                  }
                                >
                                  {isOutOfStock
                                    ? "Stok Habis"
                                    : isLowStock
                                    ? `Stok Menipis: ${med.stock} ${med.unit}`
                                    : `Tersedia: ${med.stock} ${med.unit}`}
                                </span>
                              </div>
                            </div>

                            <Button
                              type="button"
                              size="sm"
                              variant={isAdded ? "secondary" : "outline"}
                              disabled={isOutOfStock || isLocked}
                              onClick={() => handleAddMedicine(med)}
                              className="h-8 text-xs shrink-0 gap-1"
                            >
                              <Plus className="size-3" />
                              <span>{isAdded ? "Tambah" : "Pilih"}</span>
                            </Button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* CARD 2: MENAMPUNG OBAT YANG DITAMBAHKAN (HANYA 2 KOLOM: PEMAKAIAN & CATATAN) */}
              <Card className="border-line bg-surface lg:col-span-7 shadow-xs">
                <CardHeader className="border-b border-line pb-3.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-sm font-semibold text-ink-strong flex items-center gap-2">
                        <ClipboardCheck className="size-4 text-primary-700" />
                        <span>Obat yang Ditambahkan</span>
                      </CardTitle>
                    </div>
                    <Badge variant="outline" className="text-xs border-primary-200 bg-primary-50 text-primary-800">
                      {prescriptions.length} Macam Obat
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="p-4 space-y-4">
                  {prescriptions.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-line bg-paper/30 py-16 text-center">
                      <Pill className="mx-auto size-10 text-ink-muted mb-2" />
                      <p className="text-sm font-semibold text-ink-strong">Belum ada obat yang ditambahkan</p>
                      <p className="text-xs text-ink-soft max-w-sm mx-auto mt-1">
                        Cari obat di katalog sebelah kiri dan klik tombol <strong>Pilih</strong> untuk memasukkan ke lembar e-resep.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3.5 max-h-[540px] overflow-y-auto pr-1">
                      {prescriptions.map((row, idx) => {
                        const selectedMed = availableMedicines.find((m) => m.id === row.medicineId);

                        return (
                          <div
                            key={idx}
                            className="rounded-xl border border-line bg-surface p-4 space-y-3 shadow-xs"
                          >
                            {/* Baris Atas: Nama Obat & Pengatur Kuantitas + Tombol Hapus */}
                            <div className="flex items-start justify-between gap-3 border-b border-line pb-2.5">
                              <div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <h4 className="font-bold text-ink-strong text-sm">
                                    {selectedMed?.name || "Obat"}
                                  </h4>
                                  {selectedMed && checkAllergyRisk(selectedMed.name) && (
                                    <Badge className="bg-danger-soft text-danger-ink border border-danger/30 text-[9px] px-1.5 py-0">
                                      ⚠️ Risiko Alergi
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-[11px] text-ink-muted">
                                  Sediaan: {selectedMed?.dosageForm} · Satuan: {selectedMed?.unit}
                                  {selectedMed && ` · Sisa Stok: ${selectedMed.stock}`}
                                </p>
                              </div>

                              <div className="flex items-center gap-2">
                                {/* Kuantitas */}
                                <div className="flex items-center border border-line rounded-lg bg-paper">
                                  <button
                                    type="button"
                                    disabled={isLocked}
                                    onClick={() => {
                                      if (row.quantity > 1) {
                                        updatePrescriptionRow(idx, "quantity", row.quantity - 1);
                                      } else {
                                        removePrescriptionRow(idx);
                                      }
                                    }}
                                    className="p-1.5 text-ink-muted hover:text-ink-strong transition-colors disabled:opacity-50"
                                    title="Kurangi"
                                  >
                                    <Minus className="size-3" />
                                  </button>
                                  <input
                                    type="number"
                                    min="1"
                                    max={selectedMed ? selectedMed.stock : 0}
                                    value={row.quantity}
                                    disabled={isLocked}
                                    onChange={(e) => {
                                      const maxStock = selectedMed ? selectedMed.stock : 0;
                                      const raw = parseInt(e.target.value, 10) || 1;
                                      const val = Math.max(1, Math.min(raw, Math.max(1, maxStock)));
                                      if (raw > maxStock) {
                                        toast.warning(`Jumlah dibatasi sesuai stok inventaris (${maxStock} ${selectedMed?.unit}).`);
                                      }
                                      updatePrescriptionRow(idx, "quantity", val);
                                    }}
                                    className="w-10 bg-transparent text-center font-mono text-xs font-semibold text-ink-strong focus:outline-none disabled:opacity-60"
                                  />
                                  <button
                                    type="button"
                                    disabled={isLocked || (selectedMed ? row.quantity >= selectedMed.stock : false)}
                                    onClick={() => {
                                      if (selectedMed && row.quantity >= selectedMed.stock) {
                                        toast.warning(`Jumlah telah mencapai batas stok inventaris (${selectedMed.stock} ${selectedMed.unit}).`);
                                        return;
                                      }
                                      updatePrescriptionRow(idx, "quantity", row.quantity + 1);
                                    }}
                                    className="p-1.5 text-ink-muted hover:text-ink-strong transition-colors disabled:opacity-40"
                                    title="Tambah"
                                  >
                                    <Plus className="size-3" />
                                  </button>
                                </div>

                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  disabled={isLocked}
                                  onClick={() => removePrescriptionRow(idx)}
                                  className="h-8 w-8 text-danger hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                                  title="Hapus Obat"
                                >
                                  <Trash2 className="size-4" />
                                </Button>
                              </div>
                            </div>

                            {/* HANYA 2 KOLOM DI BAWAH NAMA OBAT: PEMAKAIAN & CATATAN */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                              {/* Kolom 1: Pemakaian (Aturan Pakai) */}
                              <div className="space-y-1.5">
                                <Label className="text-xs font-semibold text-ink-strong">
                                  Pemakaian
                                </Label>
                                <Input
                                  value={row.dosageInstructions}
                                  placeholder="e.g. 3x1 sesudah makan"
                                  onChange={(e) =>
                                    updatePrescriptionRow(idx, "dosageInstructions", e.target.value)
                                  }
                                  className="bg-surface h-9 text-xs"
                                />
                                <div className="flex flex-wrap items-center gap-1 pt-1">
                                  {COMMON_DOSAGES.slice(0, 3).map((preset) => (
                                    <button
                                      key={preset}
                                      type="button"
                                      onClick={() => updatePrescriptionRow(idx, "dosageInstructions", preset)}
                                      className="rounded bg-paper px-2 py-0.5 text-[10px] text-ink-soft hover:bg-primary-50 hover:text-primary-800 border border-line transition-colors"
                                    >
                                      {preset.split(" ")[0]} {preset.split(" ")[2] || ""}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* Kolom 2: Catatan */}
                              <div className="space-y-1.5">
                                <Label className="text-xs font-semibold text-ink-strong">
                                  Catatan
                                </Label>
                                <Input
                                  value={row.notes || ""}
                                  placeholder="e.g. Habiskan, Bila demam..."
                                  onChange={(e) =>
                                    updatePrescriptionRow(idx, "notes", e.target.value)
                                  }
                                  className="bg-surface h-9 text-xs"
                                />
                                <div className="flex flex-wrap items-center gap-1 pt-1">
                                  {COMMON_NOTES.slice(0, 3).map((notePreset) => (
                                    <button
                                      key={notePreset}
                                      type="button"
                                      onClick={() => updatePrescriptionRow(idx, "notes", notePreset)}
                                      className="rounded bg-paper px-2 py-0.5 text-[10px] text-ink-muted hover:bg-primary-50 hover:text-primary-800 border border-line transition-colors"
                                    >
                                      {notePreset}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex justify-between items-center pt-3 border-t border-line mt-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setActiveTab("soap");
                        window.scrollTo({ top: 260, behavior: "smooth" });
                      }}
                      className="group gap-2 text-xs text-ink-soft hover:text-ink-strong transition-all duration-200 active:scale-95"
                    >
                      <ArrowLeft className="size-3.5 transition-transform duration-300 group-hover:-translate-x-1" />
                      <span>Kembali ke Pemeriksaan SOAP</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>

        {/* Footer Actions */}
        <Card className="border-line bg-surface">
          <CardContent className="p-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center space-x-2">
              <Checkbox
                id="markCompleted"
                checked={markCompleted}
                onCheckedChange={(c) => setMarkCompleted(!!c)}
              />
              <Label htmlFor="markCompleted" className="text-xs font-medium text-ink-strong cursor-pointer">
                Selesaikan sesi pemeriksaan
              </Label>
            </div>

            <div className="flex items-center gap-3 justify-end">
              <Button variant="outline" type="button" asChild disabled={loading}>
                <Link href="/dokter" onClick={clearActiveExam}>
                  Batal
                </Link>
              </Button>
              <Button
                type="submit"
                disabled={loading || isLocked}
                className="gap-2 bg-primary-700 hover:bg-primary-800 text-surface disabled:opacity-50"
              >
                <ClipboardCheck className="size-4" />
                <span>
                  {isPaidLocked
                    ? "Terkunci (Sudah Dibayar)"
                    : isPharmacyLocked
                    ? "Terkunci oleh Farmasi"
                    : loading
                    ? "Menyimpan Data..."
                    : "Simpan Rekam Medis & E-Resep"}
                </span>
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
