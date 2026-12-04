"use client";

import { useState } from "react";
import { FileText, Printer, HeartPulse, Send, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type CertificateType = "sakit" | "sehat" | "rujukan";

type Props = {
  appointmentId: string;
  patientName: string;
  defaultReason?: string | null;
  size?: "sm" | "default";
};

export function MedicalCertificateMenu({
  appointmentId,
  patientName,
  defaultReason,
  size = "sm",
}: Props) {
  const [customType, setCustomType] = useState<CertificateType | null>(null);
  const [days, setDays] = useState("2");
  const [purpose, setPurpose] = useState("Keperluan Administrasi / Melamar Pekerjaan");
  const [targetFacility, setTargetFacility] = useState("RSUD / Rumah Sakit Rujukan Terdekat");
  const [targetPoli, setTargetPoli] = useState("Poli Spesialis Terkait");
  const [reason, setReason] = useState(defaultReason || "");

  function openCertificate(type: CertificateType, params?: Record<string, string>) {
    const qs = new URLSearchParams({ type, ...params });
    window.open(
      `/api/surat-keterangan/${appointmentId}?${qs.toString()}`,
      "_blank",
      "noopener,noreferrer",
    );
  }

  function handleCustomSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!customType) return;

    if (customType === "sakit") {
      openCertificate("sakit", { days: days || "2" });
    } else if (customType === "sehat") {
      openCertificate("sehat", { purpose });
    } else {
      openCertificate("rujukan", {
        targetFacility,
        targetPoli,
        reason,
      });
    }
    setCustomType(null);
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size={size}
            className="h-8 gap-1.5 text-xs border-primary-200 text-primary-800 hover:bg-primary-50"
          >
            <Printer className="size-3.5 text-primary-700" />
            <span>Cetak Surat</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="text-xs text-ink-muted">
            One-Click Surat Keterangan
          </DropdownMenuLabel>
          <DropdownMenuSeparator />

          <DropdownMenuItem
            onClick={() => openCertificate("sakit")}
            className="gap-2 text-xs cursor-pointer"
          >
            <FileText className="size-3.5 text-amber-600" />
            <span>Surat Keterangan Sakit (2 Hari)</span>
          </DropdownMenuItem>

          <DropdownMenuItem
            onClick={() => openCertificate("sehat")}
            className="gap-2 text-xs cursor-pointer"
          >
            <HeartPulse className="size-3.5 text-emerald-600" />
            <span>Surat Keterangan Sehat</span>
          </DropdownMenuItem>

          <DropdownMenuItem
            onClick={() => openCertificate("rujukan")}
            className="gap-2 text-xs cursor-pointer"
          >
            <Send className="size-3.5 text-blue-600" />
            <span>Surat Rujukan Medis</span>
          </DropdownMenuItem>

          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-[11px] font-normal text-ink-muted">
            Atur Detail Sebelum Cetak
          </DropdownMenuLabel>

          <DropdownMenuItem
            onClick={() => setCustomType("sakit")}
            className="gap-2 text-xs cursor-pointer text-ink-soft"
          >
            <Settings2 className="size-3.5" />
            <span>Atur Hari Surat Sakit...</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => setCustomType("sehat")}
            className="gap-2 text-xs cursor-pointer text-ink-soft"
          >
            <Settings2 className="size-3.5" />
            <span>Atur Keperluan Surat Sehat...</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => setCustomType("rujukan")}
            className="gap-2 text-xs cursor-pointer text-ink-soft"
          >
            <Settings2 className="size-3.5" />
            <span>Atur Tujuan Rujukan...</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={customType !== null} onOpenChange={(open) => !open && setCustomType(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">
              {customType === "sakit"
                ? "Cetak Surat Keterangan Sakit"
                : customType === "sehat"
                ? "Cetak Surat Keterangan Sehat"
                : "Cetak Surat Rujukan Medis"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Pasien: <span className="font-semibold text-ink-strong">{patientName}</span> · Kop klinik akan terisi otomatis.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCustomSubmit} className="space-y-4">
            {customType === "sakit" && (
              <div className="space-y-1.5">
                <Label htmlFor="cert-days" className="text-xs font-medium">
                  Jumlah Hari Istirahat
                </Label>
                <Input
                  id="cert-days"
                  type="number"
                  min={1}
                  max={30}
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                  required
                />
              </div>
            )}

            {customType === "sehat" && (
              <div className="space-y-1.5">
                <Label htmlFor="cert-purpose" className="text-xs font-medium">
                  Keperluan Surat Sehat
                </Label>
                <Input
                  id="cert-purpose"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="Contoh: Melamar pekerjaan, pendaftaran sekolah..."
                  required
                />
              </div>
            )}

            {customType === "rujukan" && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cert-facility" className="text-xs font-medium">
                    Rumah Sakit / Faskes Tujuan
                  </Label>
                  <Input
                    id="cert-facility"
                    value={targetFacility}
                    onChange={(e) => setTargetFacility(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cert-poli" className="text-xs font-medium">
                    Poli / Spesialis Tujuan
                  </Label>
                  <Input
                    id="cert-poli"
                    value={targetPoli}
                    onChange={(e) => setTargetPoli(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cert-reason" className="text-xs font-medium">
                    Diagnosis / Alasan Rujukan
                  </Label>
                  <Textarea
                    id="cert-reason"
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Keterangan klinis atau diagnosis sementara..."
                  />
                </div>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCustomType(null)}>
                Batal
              </Button>
              <Button type="submit" className="gap-1.5 bg-primary-700 hover:bg-primary-800 text-surface">
                <Printer className="size-3.5" />
                Generate &amp; Cetak
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
