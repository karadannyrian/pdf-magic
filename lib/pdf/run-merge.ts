type Reply = {done: number} | {bytes: Uint8Array<ArrayBuffer>} | {error: string};

export function runMerge(files: File[], onProgress: (n: number) => void, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    const worker = new Worker(new URL("./merge.worker.ts", import.meta.url), {type: "module"});
    const cleanup = () => {
      signal.removeEventListener("abort", abort);
      worker.terminate();
    };
    const abort = () => { cleanup(); reject(signal.reason); };
    signal.addEventListener("abort", abort, {once: true});
    worker.onmessage = ({data}: MessageEvent<Reply>) => {
      if ("done" in data) { onProgress(data.done); return; }
      cleanup();
      if ("error" in data) reject(new Error(data.error));
      else resolve(data.bytes);
    };
    const onWorkerError = () => { cleanup(); reject(new Error("The merge worker stopped. Try a smaller batch.")); };
    worker.onerror = onWorkerError;
    worker.onmessageerror = onWorkerError;
    worker.postMessage(files);
  });
}
