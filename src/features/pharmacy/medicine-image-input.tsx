"use client";

import { useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

async function convertToWebpFile(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 800;
  let width = bitmap.width;
  let height = bitmap.height;

  if (width > maxDim || height > maxDim) {
    const scale = Math.min(maxDim / width, maxDim / height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return file;
  }

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", 0.85),
  );
  if (!blob) return file;

  const baseName = file.name.replace(/\.[^.]+$/, "") || "medicine";
  return new File([blob], `${baseName}.webp`, { type: "image/webp" });
}

export function MedicineImageInput({ defaultImageUrl }: { defaultImageUrl?: string | null }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(defaultImageUrl ?? null);
  const [converting, setConverting] = useState(false);
  const [fileInfo, setFileInfo] = useState<string | null>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setConverting(true);
    try {
      const webpFile = await convertToWebpFile(file);
      const dt = new DataTransfer();
      dt.items.add(webpFile);
      if (inputRef.current) {
        inputRef.current.files = dt.files;
      }
      const nextUrl = URL.createObjectURL(webpFile);
      setPreviewUrl(nextUrl);
      setFileInfo(`WebP · ${(webpFile.size / 1024).toFixed(1)} KB`);
    } catch {
      const nextUrl = URL.createObjectURL(file);
      setPreviewUrl(nextUrl);
      setFileInfo(`${(file.size / 1024).toFixed(1)} KB`);
    } finally {
      setConverting(false);
    }
  }

  function handleClear() {
    if (inputRef.current) {
      inputRef.current.value = "";
    }
    setPreviewUrl(defaultImageUrl ?? null);
    setFileInfo(null);
  }

  return (
    <div className="space-y-2 sm:col-span-2">
      <Label htmlFor="med-image">Gambar obat</Label>
      <div className="border-line bg-paper/50 flex flex-wrap items-center gap-4 rounded-xl border p-3">
        <div className="border-line bg-surface flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border p-1">
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt="Preview obat"
              className="max-h-full max-w-full object-contain"
            />
          ) : (
            <ImagePlus aria-hidden="true" className="text-ink-muted size-6" />
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <input
            ref={inputRef}
            id="med-image"
            name="image"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="text-ink-soft file:bg-primary-50 file:text-primary-800 hover:file:bg-primary-100 block w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:px-3 file:py-1.5 file:text-xs file:font-medium"
          />
          <p className="text-ink-muted text-[11px]">
            {converting
              ? "Mengonversi gambar ke WebP..."
              : fileInfo
                ? `Siap diunggah (${fileInfo})`
                : "PNG, JPG, atau WebP (otomatis dikonversi ke WebP)"}
          </p>
        </div>

        {fileInfo ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleClear}
            className="h-8 px-2 text-ink-muted hover:text-danger"
            title="Hapus pilihan gambar"
          >
            <X className="size-4" />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
