"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { recordPayment } from "@/features/cashier/actions";
export function PaymentForm({ recordId, medicineTotal }: { recordId: string; medicineTotal: number }) {
  const [consultation, setConsultation] = useState("");
  const [procedure, setProcedure] = useState("0");
  const total = medicineTotal + Number(consultation || 0) + Number(procedure || 0);
  return <form action={recordPayment} className="grid gap-3 sm:grid-cols-2">
    <input type="hidden" name="recordId" value={recordId}/>
    <input type="hidden" name="expectedMedicineTotal" value={medicineTotal.toFixed(2)} />
    <label>Biaya konsultasi (Rp)<Input name="serviceFee" type="number" min="0" max="999999999" step="0.01" value={consultation} onChange={e => setConsultation(e.target.value)} required /></label>
    <label>Biaya tindakan (Rp)<Input name="procedureFee" type="number" min="0" max="999999999" step="0.01" value={procedure} onChange={e => setProcedure(e.target.value)} required /></label>
    <label>Metode pembayaran<select name="method" className="block w-full rounded-md border p-2"><option value="CASH">Tunai</option><option value="TRANSFER">Transfer</option><option value="QRIS">QRIS</option></select></label>
    <p className="font-bold self-end" aria-live="polite">Total tagihan: Rp{total.toLocaleString("id-ID")}</p>
    <label className="sm:col-span-2"><input type="checkbox" name="confirmed" value="yes" required /> Pembayaran benar-benar sudah diterima.</label>
    <Button type="submit">Catat pembayaran</Button>
  </form>;
}
