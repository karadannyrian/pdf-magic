export const MAX_BYTES = 100 * 1024 * 1024;
export const MAX_FILES = 30;
export const MAX_SCAN_PAGES = 200;

export function validateFiles(files: readonly Pick<File, "name" | "size">[]) {
  if (files.length > MAX_FILES) throw new Error("Choose at most 30 PDFs per job.");
  if (files.some(file => !/\.pdf$/i.test(file.name) || file.size === 0)) {
    throw new Error("Choose non-empty files ending in .pdf.");
  }
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES) {
    throw new Error("Choose no more than 100 MiB of PDFs per job.");
  }
}

export function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KiB`;
  return `${(size / 1024 / 1024).toFixed(1)} MiB`;
}

export function moveItem<T>(items: T[], index: number, target: number) {
  if (index < 0 || target < 0 || index >= items.length || target >= items.length || index === target) return items;
  const reordered = [...items];
  const [item] = reordered.splice(index, 1);
  reordered.splice(target, 0, item);
  return reordered;
}

export const scanPresets = {
  readable: { label: "Sharper", dpi: 170, quality: 0.84 },
  balanced: { label: "Balanced", dpi: 135, quality: 0.72 },
  small: { label: "Small", dpi: 105, quality: 0.58 },
  maximum: { label: "Maximum compression", dpi: 72, quality: 0.38 },
} as const;
export type ScanPreset = keyof typeof scanPresets;
export type ScanSettings = { dpi: number; quality: number; longEdge?: number };
