"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui-kit/native-select";
import { SubmitButton } from "@/components/ui-kit/submit-button";
import { recordPayment } from "@/features/cashier/actions";

const rupiah = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

export function PaymentForm({
  recordId,
  medicineTotal,
}: {
  recordId: string;
  medicineTotal: number;
}) {
  const [consultation, setConsultation] = useState("");
  const [procedure, setProcedure] = useState("0");

  const serviceValue = Math.max(0, Number(consultation || 0));
  const procedureValue = Math.max(0, Number(procedure || 0));
  const total = medicineTotal + serviceValue + procedureValue;

  return (
    <form action={recordPayment} className="space-y-4">
      <input type="hidden" name="recordId" value={recordId} />
      <input type="hidden" name="expectedMedicineTotal" value={medicineTotal.toFixed(2)} />

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor={`service-fee-${recordId}`}>Biaya konsultasi (Rp)</Label>
          <Input
            id={`service-fee-${recordId}`}
            name="serviceFee"
            type="number"
            min="0"
            max="999999999"
            step="0.01"
            placeholder="Contoh: 50000"
            value={consultation}
            onChange={(e) => setConsultation(e.target.value)}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`procedure-fee-${recordId}`}>Biaya tindakan (Rp)</Label>
          <Input
            id={`procedure-fee-${recordId}`}
            name="procedureFee"
            type="number"
            min="0"
            max="999999999"
            step="0.01"
            value={procedure}
            onChange={(e) => setProcedure(e.target.value)}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`method-${recordId}`}>Metode pembayaran</Label>
          <NativeSelect id={`method-${recordId}`} name="method" defaultValue="CASH">
            <option value="CASH">Tunai</option>
            <option value="TRANSFER">Transfer</option>
            <option value="QRIS">QRIS</option>
          </NativeSelect>
        </div>
      </div>

      <div className="border-line bg-paper flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3.5">
        <p className="tabular text-ink-soft text-sm">
          Obat {rupiah(medicineTotal)}, Konsultasi {rupiah(serviceValue)}, Tindakan{" "}
          {rupiah(procedureValue)}
        </p>
        <div className="text-right" aria-live="polite">
          <p className="text-ink-muted text-xs">Total tagihan</p>
          <p className="tabular text-ink-strong text-xl font-bold">{rupiah(total)}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <label
          htmlFor={`confirm-${recordId}`}
          className="text-ink flex cursor-pointer items-start gap-2.5 text-sm"
        >
          <input
            id={`confirm-${recordId}`}
            type="checkbox"
            name="confirmed"
            value="yes"
            required
            className="accent-primary-700 mt-1 size-4 shrink-0 rounded"
          />
          <span>Saya pastikan pembayaran dari pasien benar-benar sudah diterima.</span>
        </label>

        <SubmitButton pendingLabel="Mencatat pembayaran..." className="shrink-0">
          <CheckCircle2 aria-hidden="true" className="size-4" />
          Catat Pembayaran
        </SubmitButton>
      </div>
    </form>
  );
}
