"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Pill, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { dispensePrescriptionDirect } from "./actions";

type Item = {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  instructions: string;
  notes: string | null;
};

export function DispenseActionButton({
  recordId,
  patient,
  doctor,
  items,
}: {
  recordId: string;
  patient: string;
  doctor: string;
  items: Item[];
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const labelsRef = useRef<HTMLDivElement>(null);

  function triggerPrintPopup() {
    const w = window.open("", "_blank", "width=680,height=720");
    if (!w || !labelsRef.current) {
      if (w) w.close();
      return;
    }
    w.document.title = "Etiket Resep";
    const style = w.document.createElement("style");
    style.textContent =
      "body{font:14px Arial,sans-serif;color:#111;margin:16px}.etiket{border:1px solid #111;border-radius:6px;padding:12px;margin:0 0 12px;width:85mm;max-width:100%;box-sizing:border-box;break-inside:avoid}p{margin:5px 0}h3{margin:0 0 8px}";
    w.document.head.appendChild(style);
    w.document.body.appendChild(w.document.importNode(labelsRef.current, true));
    w.focus();
    w.print();
  }

  async function handleConfirm() {
    setLoading(true);
    try {
      const res = await dispensePrescriptionDirect(recordId);
      if (!res.ok) {
        toast.error(res.message || "Gagal menyerahkan obat.");
        setConfirming(false);
        return;
      }

      toast.success(res.message || "Obat diserahkan.");
      triggerPrintPopup();
      router.refresh();
    } catch {
      toast.error("Terjadi kendala saat menyerahkan obat.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-2">
        {!confirming ? (
          <Button
            type="button"
            size="sm"
            onClick={() => setConfirming(true)}
            className="gap-1.5"
          >
            <Pill className="size-3.5" />
            <span>Berikan Obat</span>
          </Button>
        ) : (
          <>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={loading}
              onClick={() => setConfirming(false)}
              className="h-8 px-2 text-xs text-ink-muted hover:text-ink-strong"
              title="Batal"
            >
              <X className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={loading}
              onClick={handleConfirm}
              className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <CheckCircle2 className="size-3.5" />
              <span>{loading ? "Memproses..." : "Konfirmasi"}</span>
            </Button>
          </>
        )}
      </div>

      {/* Template Etiket Tersembunyi untuk Auto-Print Popup */}
      <div className="hidden" aria-hidden="true">
        <div ref={labelsRef}>
          {items.map((item) => (
            <section key={item.id} className="etiket">
              <h3>Etiket Obat</h3>
              <p>Resep: {recordId}</p>
              <p>Pasien: {patient}</p>
              <p>Dokter: {doctor}</p>
              <p>
                <strong>{item.name}</strong>: {item.quantity} {item.unit}
              </p>
              <p>Aturan: {item.instructions}</p>
              {item.notes ? <p>Catatan: {item.notes}</p> : null}
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
