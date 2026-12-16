type Reply = {done: number; total: number} | {bytes: Uint8Array<ArrayBuffer>} | {error: string};

export function runMerge(files: File[], onProgress: (n: number) => void, signal: AbortSignal) {
  return runWorker(files, onProgress, signal);
}

export function runOptimize(file: File, onProgress: (done: number, total: number) => void, signal: AbortSignal) {
  return runWorker(file, onProgress, signal);
}

function runWorker(input: File[] | File, onProgress: (done: number, total: number) => void, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    const worker = Array.isArray(input)
      ? new Worker(new URL("./merge.worker.ts", import.meta.url), {type: "module"})
      : new Worker(new URL("./optimize.worker.ts", import.meta.url), {type: "module"});
    const cleanup = () => {
      signal.removeEventListener("abort", abort);
      worker.terminate();
    };
    const abort = () => { cleanup(); reject(signal.reason); };
    signal.addEventListener("abort", abort, {once: true});
    worker.onmessage = ({data}: MessageEvent<Reply>) => {
      if ("done" in data) { onProgress(data.done, data.total); return; }
      cleanup();
      if ("error" in data) reject(new Error(data.error));
      else resolve(data.bytes);
    };
    const onWorkerError = () => { cleanup(); reject(new Error("PDF processing stopped. Try a smaller input.")); };
    worker.onerror = onWorkerError;
    worker.onmessageerror = onWorkerError;
    worker.postMessage(input);
  });
}
