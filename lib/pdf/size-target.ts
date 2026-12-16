export const targetsMB = [1, 2, 5, 10] as const;
export type TargetMB = typeof targetsMB[number];
export const bytesFor = (target: TargetMB) => target * 1_000_000;
export type ScanSettings = { dpi: number; quality: number; longEdge: number };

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
  target: TargetMB,
  encode: (settings: ScanSettings, attempt: number, total: number) => Promise<T>,
  signal: AbortSignal,
): Promise<TargetResult<T>> {
  const limit = bytesFor(target);
  let smallestBytes = Infinity;
  for (const [index, settings] of colorAttempts.entries()) {
    signal.throwIfAborted();
    const output = await encode(settings, index + 1, colorAttempts.length);
    signal.throwIfAborted();
    if (output.byteLength < limit) return { output };
    smallestBytes = Math.min(smallestBytes, output.byteLength);
  }
  return { smallestBytes };
}
