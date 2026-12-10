"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Users,
  Search,
  Calendar,
  Clock,
  FileText,
  Activity,
  AlertCircle,
  Pill,
  ChevronDown,
  Info,
  MapPin,
  Phone,
  UserCheck,
  Cake,
  UserRound,
  Hourglass,
  Loader2,
  X,
  Pencil,
  Check,
} from "lucide-react";
import { updatePatientContactFieldAction } from "../actions";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import type { AppointmentStatus } from "@prisma/client";
import type { SerializedMedicine } from "../queries";

type PatientItem = {
  id: string;
  name: string;
  medicalRecordNumber: string;
  nik: string | null;
  birthDate: Date;
  gender: string;
  bloodType: string | null;
  allergies: string | null;
  specialConditions: string | null;
  phone: string | null;
  address: string | null;
  createdAt: Date;
  appointments: {
    id: string;
    appointmentDate: Date;
    startTime: string;
    endTime: string;
    queueNumber: number | null;
    status: AppointmentStatus;
    chiefComplaint: string | null;
    doctor: { name: string };
    medicalRecord: {
      id: string;
      pharmacyStatus?: "WAITING" | "PROCESSING" | "READY" | "DISPENSED" | null;
      subjective: string | null;
      objective: string | null;
      assessment: string | null;
      plan: string | null;
      bloodPressure: string | null;
      bodyTemperature: number | null;
      bodyWeight: number | null;
      pulseRate: number | null;
      createdAt: Date;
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

type Props = {
  initialPatients: PatientItem[];
  searchQuery: string;
};

function calculateAge(birthDate: Date | string) {
  const b = new Date(birthDate);
  const now = new Date();
  let age = now.getUTCFullYear() - b.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - b.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < b.getUTCDate())) {
    age--;
  }
  return Math.max(0, age);
}

export function PatientHistoryViewer({ initialPatients, searchQuery }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(searchQuery);
  const [patients, setPatients] = useState<PatientItem[]>(initialPatients);
  const [isSearching, setIsSearching] = useState(false);
  const [expandedPatientId, setExpandedPatientId] = useState<string | null>(null);
  const [viewingAppointment, setViewingAppointment] = useState<
    PatientItem["appointments"][0] | null
  >(null);
  const [editingField, setEditingField] = useState<{
    patientId: string;
    field: "address" | "phone";
  } | null>(null);
  const [editValue, setEditValue] = useState("");
  const [isSavingField, setIsSavingField] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const isFirstRender = useRef(true);

  useEffect(() => {
    setPatients(initialPatients);
  }, [initialPatients]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(
          `/api/dokter/pasien?q=${encodeURIComponent(query.trim())}`,
          { signal: controller.signal },
        );
        if (res.ok) {
          const data = (await res.json()) as { patients?: PatientItem[] };
          if (Array.isArray(data.patients)) {
            setPatients(data.patients);
          }
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          // Abaikan error jaringan sementara saat mengetik
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams(searchParams);
    if (query.trim()) {
      params.set("q", query.trim());
    } else {
      params.delete("q");
    }
    router.replace(`/dokter/pasien${params.toString() ? `?${params.toString()}` : ""}`);
  }

  function togglePatient(id: string) {
    setExpandedPatientId((prev) => (prev === id ? null : id));
  }

  function startEditingField(patientId: string, field: "address" | "phone") {
    setEditingField({ patientId, field });
    setEditValue("");
    setFieldError(null);
  }

  function cancelEditingField() {
    setEditingField(null);
    setEditValue("");
    setFieldError(null);
  }

  async function handleSaveField(e: React.FormEvent) {
    e.preventDefault();
    if (!editingField || isSavingField) return;

    const { patientId, field } = editingField;
    setIsSavingField(true);
    setFieldError(null);

    const res = await updatePatientContactFieldAction(patientId, field, editValue);
    setIsSavingField(false);

    if (!res.ok) {
      setFieldError(res.message ?? "Gagal menyimpan data pasien.");
      return;
    }

    const savedValue = res.data?.value ?? editValue.trim();
    setPatients((prev) =>
      prev.map((p) => (p.id === patientId ? { ...p, [field]: savedValue } : p)),
    );
    cancelEditingField();
  }

  function renderContactField(
    patient: PatientItem,
    field: "address" | "phone",
    label: string,
    placeholder: string,
  ) {
    const isEditing =
      editingField?.patientId === patient.id && editingField.field === field;
    const rawValue = patient[field]?.trim();

    if (isEditing) {
      return (
        <form onSubmit={handleSaveField} className="mt-1 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <Input
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") cancelEditingField();
              }}
              placeholder={placeholder}
              disabled={isSavingField}
              autoFocus
              maxLength={field === "phone" ? 20 : 500}
              className="h-7 bg-surface px-2 text-xs"
            />
            <button
              type="submit"
              disabled={isSavingField}
              aria-label={`Simpan ${label}`}
              className="bg-primary-700 hover:bg-primary-800 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-white transition-colors disabled:opacity-50"
            >
              {isSavingField ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Check className="size-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={cancelEditingField}
              disabled={isSavingField}
              aria-label={`Batal ubah ${label}`}
              className="border-line text-ink-muted hover:text-ink-strong hover:bg-paper inline-flex size-7 shrink-0 items-center justify-center rounded-md border transition-colors"
            >
              <X className="size-3.5" />
            </button>
          </div>
          {fieldError && (
            <p className="text-danger text-[11px] font-medium">{fieldError}</p>
          )}
        </form>
      );
    }

    if (rawValue) {
      return (
        <p className="text-ink-strong mt-0.5 text-xs font-medium">{rawValue}</p>
      );
    }

    return (
      <div className="mt-0.5 flex items-center gap-1.5">
        <p className="text-ink-strong text-xs font-medium">-</p>
        <button
          type="button"
          onClick={() => startEditingField(patient.id, field)}
          title={`Tambah ${label}`}
          aria-label={`Tambah ${label}`}
          className="text-ink-muted hover:text-primary-700 hover:bg-primary-50 inline-flex size-5 items-center justify-center rounded transition-colors"
        >
          <Pencil className="size-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink-strong">Daftar Pasien</h1>
        <p className="text-sm text-ink-soft">
          Klik kartu pasien untuk membuka profil lengkap dan histori appointment.
        </p>
      </div>

      {/* Search Bar (AJAX Live Search) */}
      <Card className="border-line bg-surface">
        <CardContent className="p-4">
          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="relative flex-1">
              {isSearching ? (
                <Loader2 className="absolute left-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-primary-700" />
              ) : (
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
              )}
              <Input
                placeholder="Ketik nama pasien, Nomor Rekam Medis (RM), atau NIK..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="pl-9 pr-9 bg-surface text-sm"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    if (searchQuery) router.replace("/dokter/pasien");
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-strong"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Daftar Card Pasien (Expandable ke Bawah dengan Animasi) */}
      {patients.length === 0 ? (
        <Card className="border-line border-dashed bg-paper/40 py-16 text-center">
          <CardContent>
            <Users className="mx-auto size-12 text-ink-muted mb-3" />
            <h3 className="text-base font-semibold text-ink-strong">
              {query.trim() ? "Pasien tidak ditemukan" : "Daftar Pasien Kosong"}
            </h3>
            <p className="text-sm text-ink-soft max-w-sm mx-auto mt-1">
              {query.trim()
                ? `Tidak ada pasien yang cocok dengan kata kunci "${query.trim()}". Silakan coba kata kunci lain.`
                : "Gunakan kolom pencarian di atas untuk menemukan data pasien klinik."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {patients.map((patient) => {
            const isExpanded = expandedPatientId === patient.id;

            return (
              <div
                key={patient.id}
                className={`border-line bg-surface shadow-card overflow-hidden rounded-2xl border transition-colors duration-200 ${
                  isExpanded ? "border-primary-400 ring-1 ring-primary-200" : "hover:border-primary-300"
                }`}
              >
                {/* Header Card: Hanya Nama & ID Pasien */}
                <button
                  type="button"
                  onClick={() => togglePatient(patient.id)}
                  aria-expanded={isExpanded}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-primary-50/30"
                >
                  <div className="min-w-0 space-y-1">
                    <h3 className="text-ink-strong truncate text-base font-bold">
                      {patient.name}
                    </h3>
                    <p className="text-primary-700 font-mono text-xs font-medium">
                      {patient.medicalRecordNumber}
                    </p>
                  </div>

                  <ChevronDown
                    className={`text-ink-muted size-5 shrink-0 transition-transform duration-300 ${
                      isExpanded ? "rotate-180 text-primary-700" : ""
                    }`}
                  />
                </button>

                {/* Konten Detail Expandable ke Bawah dengan Animasi Halus */}
                <div
                  className={`grid transition-all duration-300 ease-out ${
                    isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="border-line space-y-5 border-t bg-paper/30 p-5">
                      {/* Grid 2 Kolom sesuai susunan:
                          Kiri: Alamat, No. HP, Waktu Pendaftaran
                          Kanan: Tanggal Lahir, Umur, Jenis Kelamin */}
                      <div className="border-line bg-surface grid grid-cols-1 gap-4 rounded-xl border p-4 sm:grid-cols-2">
                        <div className="flex items-start gap-2.5">
                          <MapPin className="text-primary-700 mt-0.5 size-4 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <p className="text-ink-muted text-xs">Alamat</p>
                            {renderContactField(
                              patient,
                              "address",
                              "Alamat",
                              "Masukkan alamat pasien...",
                            )}
                          </div>
                        </div>

                        <div className="flex items-start gap-2.5">
                          <Cake className="text-primary-700 mt-0.5 size-4 shrink-0" />
                          <div>
                            <p className="text-ink-muted text-xs">Tanggal Lahir</p>
                            <p className="text-ink-strong mt-0.5 text-xs font-medium">
                              {new Date(patient.birthDate).toLocaleDateString("id-ID", {
                                day: "numeric",
                                month: "long",
                                year: "numeric",
                                timeZone: "UTC",
                              })}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start gap-2.5">
                          <Phone className="text-primary-700 mt-0.5 size-4 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <p className="text-ink-muted text-xs">No. HP</p>
                            {renderContactField(
                              patient,
                              "phone",
                              "No. HP",
                              "Contoh: 081234567890",
                            )}
                          </div>
                        </div>

                        <div className="flex items-start gap-2.5">
                          <Hourglass className="text-primary-700 mt-0.5 size-4 shrink-0" />
                          <div>
                            <p className="text-ink-muted text-xs">Umur</p>
                            <p className="text-ink-strong mt-0.5 text-xs font-medium">
                              {calculateAge(patient.birthDate)} tahun
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start gap-2.5">
                          <UserCheck className="text-primary-700 mt-0.5 size-4 shrink-0" />
                          <div>
                            <p className="text-ink-muted text-xs">Waktu Pendaftaran</p>
                            <p className="text-ink-strong mt-0.5 text-xs font-medium">
                              {new Date(patient.createdAt).toLocaleString("id-ID", {
                                day: "numeric",
                                month: "long",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                                timeZone: "Asia/Jakarta",
                              })}{" "}
                              WIB
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start gap-2.5">
                          <UserRound className="text-primary-700 mt-0.5 size-4 shrink-0" />
                          <div>
                            <p className="text-ink-muted text-xs">Jenis Kelamin</p>
                            <p className="text-ink-strong mt-0.5 text-xs font-medium">
                              {patient.gender === "MALE" ? "Laki-laki" : "Perempuan"}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Alergi / Kondisi Khusus */}
                      {(patient.allergies || patient.specialConditions) && (
                        <div className="border-danger/30 bg-danger-soft text-danger-ink rounded-xl border p-3 text-xs">
                          <div className="flex items-start gap-2">
                            <AlertCircle className="text-danger mt-0.5 size-4 shrink-0" />
                            <div className="space-y-0.5">
                              {patient.allergies && (
                                <p>
                                  <span className="font-bold">Alergi:</span> {patient.allergies}
                                </p>
                              )}
                              {patient.specialConditions && (
                                <p>
                                  <span className="font-bold">Kondisi Khusus:</span>{" "}
                                  {patient.specialConditions}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Histori Appointment */}
                      <div className="space-y-3">
                        <h4 className="text-ink-strong flex items-center gap-2 text-sm font-bold">
                          <Calendar className="text-primary-700 size-4" />
                          <span>Histori Appointment ({patient.appointments.length})</span>
                        </h4>

                        {patient.appointments.length === 0 ? (
                          <p className="text-ink-muted border-line bg-surface rounded-xl border border-dashed py-6 text-center text-xs italic">
                            Pasien ini belum memiliki riwayat appointment.
                          </p>
                        ) : (
                          <div className="space-y-2.5">
                            {patient.appointments.map((app) => {
                              const hasPrescriptions =
                                app.medicalRecord && app.medicalRecord.prescriptions.length > 0;

                              return (
                                <div
                                  key={app.id}
                                  className="border-line bg-surface rounded-xl border p-3.5 space-y-2"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-ink-strong">
                                      <span>
                                        {new Date(app.appointmentDate).toLocaleDateString("id-ID", {
                                          day: "numeric",
                                          month: "short",
                                          year: "numeric",
                                        })}
                                      </span>
                                      <span className="text-ink-muted">·</span>
                                      <span className="flex items-center gap-1 font-normal text-ink-soft">
                                        <Clock className="size-3.5" />
                                        {app.startTime} WIB
                                      </span>
                                    </div>
                                    <Badge variant="outline" className="text-[10px]">
                                      {app.status}
                                    </Badge>
                                  </div>

                                  <p className="text-ink-soft text-xs">
                                    <span className="text-ink-strong font-medium">Dokter:</span>{" "}
                                    {app.doctor.name}
                                  </p>

                                  {app.chiefComplaint && (
                                    <p className="text-ink-soft text-xs">
                                      <span className="text-ink-strong font-medium">Keluhan:</span>{" "}
                                      {app.chiefComplaint}
                                    </p>
                                  )}

                                  {app.medicalRecord ? (
                                    <div className="flex flex-wrap items-center gap-2 pt-1">
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setViewingAppointment(app)}
                                        className="h-7 gap-1.5 text-xs border-primary-200 text-primary-700 hover:bg-primary-50"
                                      >
                                        <FileText className="size-3.5" />
                                        Buka Catatan Pemeriksaan &amp; Resep
                                      </Button>

                                      {hasPrescriptions && (
                                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-primary-700 bg-primary-50 px-2 py-0.5 rounded border border-primary-200">
                                          <Pill className="size-3 text-primary-600" />
                                          {app.medicalRecord.prescriptions.length} Obat
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <p className="text-ink-muted text-[11px] italic">
                                      Belum ada catatan rekam medis untuk appointment ini.
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Detail Catatan Appointment (SOAP & Resep) */}
      {viewingAppointment && viewingAppointment.medicalRecord && (
        <Dialog open={!!viewingAppointment} onOpenChange={() => setViewingAppointment(null)}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base font-semibold text-ink-strong">
                <FileText className="size-4 text-primary-700" />
                Catatan Rekam Medis &amp; E-Resep Pasien
              </DialogTitle>
              <DialogDescription className="text-xs text-ink-soft">
                Kunjungan tanggal{" "}
                {new Date(viewingAppointment.appointmentDate).toLocaleDateString("id-ID", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}{" "}
                oleh {viewingAppointment.doctor.name}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2 text-sm">
              {/* Tanda Vital */}
              <div className="rounded-xl border border-line bg-paper/60 p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-strong">
                  <Activity className="size-3.5 text-primary-600" />
                  <span>Tanda Vital</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div>
                    <span className="text-ink-muted">Tensi Darah:</span>
                    <p className="font-semibold text-ink-strong">
                      {viewingAppointment.medicalRecord.bloodPressure || "-"} mmHg
                    </p>
                  </div>
                  <div>
                    <span className="text-ink-muted">Suhu Tubuh:</span>
                    <p className="font-semibold text-ink-strong">
                      {viewingAppointment.medicalRecord.bodyTemperature != null
                        ? `${viewingAppointment.medicalRecord.bodyTemperature}°C`
                        : "-"}
                    </p>
                  </div>
                  <div>
                    <span className="text-ink-muted">Berat Badan:</span>
                    <p className="font-semibold text-ink-strong">
                      {viewingAppointment.medicalRecord.bodyWeight != null
                        ? `${viewingAppointment.medicalRecord.bodyWeight} kg`
                        : "-"}
                    </p>
                  </div>
                  <div>
                    <span className="text-ink-muted">Denyut Nadi:</span>
                    <p className="font-semibold text-ink-strong">
                      {viewingAppointment.medicalRecord.pulseRate != null
                        ? `${viewingAppointment.medicalRecord.pulseRate} bpm`
                        : "-"}
                    </p>
                  </div>
                </div>
              </div>

              {/* SOAP Details */}
              <div className="space-y-3">
                <div className="rounded-lg border border-line p-3">
                  <span className="text-xs font-bold text-primary-800">
                    S — Subjective (Keluhan / Anamnesis)
                  </span>
                  <p className="text-xs text-ink-soft mt-1 whitespace-pre-wrap">
                    {viewingAppointment.medicalRecord.subjective || "Tidak ada catatan."}
                  </p>
                </div>

                <div className="rounded-lg border border-line p-3">
                  <span className="text-xs font-bold text-primary-800">
                    O — Objective (Pemeriksaan Fisik)
                  </span>
                  <p className="text-xs text-ink-soft mt-1 whitespace-pre-wrap">
                    {viewingAppointment.medicalRecord.objective || "Tidak ada catatan."}
                  </p>
                </div>

                <div className="rounded-lg border border-line p-3">
                  <span className="text-xs font-bold text-primary-800">
                    A — Assessment (Diagnosis / ICD-10)
                  </span>
                  <p className="text-xs text-ink-strong font-medium mt-1 whitespace-pre-wrap">
                    {viewingAppointment.medicalRecord.assessment || "Tidak ada catatan."}
                  </p>
                </div>

                <div className="rounded-lg border border-line p-3">
                  <span className="text-xs font-bold text-primary-800">
                    P — Plan (Tindakan &amp; Terapi)
                  </span>
                  <p className="text-xs text-ink-soft mt-1 whitespace-pre-wrap">
                    {viewingAppointment.medicalRecord.plan || "Tidak ada catatan."}
                  </p>
                </div>
              </div>

              {/* Resep Obat Elektronik */}
              <div className="rounded-xl border border-line p-3 space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-strong">
                    <Pill className="size-3.5 text-primary-600" />
                    <span>Resep Obat yang Diberikan (E-Resep)</span>
                  </div>
                  {viewingAppointment.medicalRecord.pharmacyStatus && (
                    <Badge
                      variant="outline"
                      className={
                        viewingAppointment.medicalRecord.pharmacyStatus === "DISPENSED"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-300 text-[10px]"
                          : viewingAppointment.medicalRecord.pharmacyStatus === "READY"
                          ? "bg-indigo-50 text-indigo-800 border-indigo-300 text-[10px]"
                          : viewingAppointment.medicalRecord.pharmacyStatus === "PROCESSING"
                          ? "bg-blue-50 text-blue-800 border-blue-300 text-[10px]"
                          : "bg-amber-50 text-amber-800 border-amber-300 text-[10px]"
                      }
                    >
                      Status Farmasi:{" "}
                      {viewingAppointment.medicalRecord.pharmacyStatus === "DISPENSED"
                        ? "Obat Selesai Diserahkan"
                        : viewingAppointment.medicalRecord.pharmacyStatus === "READY"
                        ? "Siap Diserahkan"
                        : viewingAppointment.medicalRecord.pharmacyStatus === "PROCESSING"
                        ? "Sedang Diracik"
                        : "Menunggu Antrean Farmasi"}
                    </Badge>
                  )}
                </div>
                {viewingAppointment.medicalRecord.prescriptions.length === 0 ? (
                  <p className="text-xs text-ink-muted italic">Tidak ada resep obat.</p>
                ) : (
                  <div className="space-y-2">
                    {viewingAppointment.medicalRecord.prescriptions.map((pr) => (
                      <div
                        key={pr.id}
                        className="rounded-lg bg-paper p-3 text-xs border border-line space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-ink-strong text-sm">
                            {pr.medicine.name}
                          </span>
                          <span className="font-mono font-bold text-primary-800 bg-primary-50 px-2 py-0.5 rounded border border-primary-200">
                            x{pr.quantity} {pr.medicine.unit}
                          </span>
                        </div>

                        <div className="text-ink-soft">
                          <span className="font-medium text-ink-strong">Aturan Pakai:</span>{" "}
                          <span className="font-medium text-primary-700">{pr.dosageInstructions}</span>
                        </div>

                        {pr.notes && (
                          <div className="text-[11px] text-ink-muted flex items-start gap-1 pt-0.5">
                            <Info className="size-3 shrink-0 mt-0.5 text-ink-soft" />
                            <span>
                              <span className="font-medium">Catatan:</span> {pr.notes}
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
