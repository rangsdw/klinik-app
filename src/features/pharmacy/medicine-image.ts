const IMAGE_BY_CODE: Record<string, string> = {
  "MED-001": "/images/medicines/paracetamol.webp",
  "MED-002": "/images/medicines/amoxicillin.webp",
  "MED-003": "/images/medicines/cetirizine.webp",
  "MED-004": "/images/medicines/antasida.webp",
  "MED-005": "/images/medicines/amlodipine.webp",
};

export function getMedicineImageUrl(
  code?: string | null,
  name?: string | null,
  imageUrl?: string | null,
): string | null {
  if (imageUrl && imageUrl.trim()) {
    return imageUrl.trim();
  }

  const normalizedCode = (code ?? "").trim().toUpperCase();
  if (normalizedCode && IMAGE_BY_CODE[normalizedCode]) {
    return IMAGE_BY_CODE[normalizedCode];
  }

  const lowerName = (name ?? "").toLowerCase();
  if (lowerName.includes("paracetamol")) return "/images/medicines/paracetamol.webp";
  if (lowerName.includes("amoxicillin")) return "/images/medicines/amoxicillin.webp";
  if (lowerName.includes("cetirizine")) return "/images/medicines/cetirizine.webp";
  if (lowerName.includes("antasida")) return "/images/medicines/antasida.webp";
  if (lowerName.includes("amlodipine")) return "/images/medicines/amlodipine.webp";

  return null;
}
