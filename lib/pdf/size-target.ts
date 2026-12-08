import { scanPresets, type ScanSettings } from "./files";

export const ONE_MIB = 1024 ** 2;

const attempts: readonly ScanSettings[] = [
  scanPresets.balanced,
  scanPresets.small,
  scanPresets.maximum,
  { dpi: 56, quality: 0.30 },
  { dpi: 44, quality: 0.23 },
];

type TargetResult<T> = { output: T } | { smallestBytes: number };

export async function compressUnderOneMiB<T extends { byteLength: number }>(
  encode: (settings: ScanSettings, attempt: number, total: number) => Promise<T>,
  signal: AbortSignal,
): Promise<TargetResult<T>> {
  let smallestBytes = Infinity;
  for (const [index, settings] of attempts.entries()) {
    signal.throwIfAborted();
    const output = await encode(settings, index + 1, attempts.length);
    signal.throwIfAborted();
    if (output.byteLength < ONE_MIB) return { output };
    smallestBytes = Math.min(smallestBytes, output.byteLength);
  }
  return { smallestBytes };
}
