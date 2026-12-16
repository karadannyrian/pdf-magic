import { scanPresets, type ScanSettings } from "./files";

export const ONE_MIB = 1_048_576;
export const FIVE_MB = 5_000_000;

const oneMiBAttempts: readonly ScanSettings[] = [
  scanPresets.balanced,
  scanPresets.small,
  scanPresets.maximum,
  { dpi: 56, quality: 0.30 },
  { dpi: 44, quality: 0.23 },
];

// Cap the long edge as well as DPI so oversized receipt photos cannot dominate the budget.
const colorAttempts: readonly ScanSettings[] = [
  { dpi: 150, quality: 0.72, longEdge: 1750 },
  { dpi: 125, quality: 0.42, longEdge: 1250 },
  { dpi: 120, quality: 0.19, longEdge: 990 },
  { dpi: 95, quality: 0.16, longEdge: 800 },
  { dpi: 72, quality: 0.13, longEdge: 600 },
  { dpi: 48, quality: 0.12, longEdge: 440 },
];

type TargetResult<T> = { output: T } | { smallestBytes: number };

export async function compressUnderLimit<T extends { byteLength: number }>(
  limit: typeof ONE_MIB | typeof FIVE_MB,
  encode: (settings: ScanSettings, attempt: number, total: number) => Promise<T>,
  signal: AbortSignal,
): Promise<TargetResult<T>> {
  const attempts = limit === FIVE_MB ? colorAttempts : oneMiBAttempts;
  let smallestBytes = Infinity;
  for (const [index, settings] of attempts.entries()) {
    signal.throwIfAborted();
    const output = await encode(settings, index + 1, attempts.length);
    signal.throwIfAborted();
    if (output.byteLength < limit) return { output };
    smallestBytes = Math.min(smallestBytes, output.byteLength);
  }
  return { smallestBytes };
}
