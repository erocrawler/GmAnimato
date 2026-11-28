/** The site supports Chinese and English; any locale containing "zh" is Chinese. */
export function isZhLocale(value: unknown): boolean {
  return String(value ?? "").toLowerCase().includes("zh");
}

export function normalizeLocale(value: unknown): "zh" | "en" {
  return isZhLocale(value) ? "zh" : "en";
}
