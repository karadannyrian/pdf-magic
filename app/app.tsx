import { useEffect, useRef, useState } from "react";
import { Download, FileDown, FileStack, ScanLine, ShieldCheck } from "lucide-react";
import { FileDrop } from "@/components/file-drop";
import { FileList, type SelectedPdf } from "@/components/file-list";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatBytes, moveItem, scanPresets, validateFiles, type ScanPreset } from "@/lib/pdf/files";
import { compressUnderLimit, FIVE_MB, ONE_MIB } from "@/lib/pdf/size-target";
import { runMerge, runOptimize } from "@/lib/pdf/run-worker";

type Mode = "merge" | "optimize" | "compress";
type ScanOption = ScanPreset | "under-one-mib" | "under-five-mb";
type Result = { blob: Blob; filename: string; before?: number; limitLabel?: string };

function useDownloadUrl(result: Result | null) {
  const [current, setCurrent] = useState<{blob: Blob; url: string} | null>(null);
  useEffect(() => {
    if (!result) { setCurrent(null); return; }
    const url = URL.createObjectURL(result.blob);
    setCurrent({blob: result.blob, url});
    return () => URL.revokeObjectURL(url);
  }, [result]);
  return current && current.blob === result?.blob ? current.url : undefined;
}

export function App() {
  const [mode, setMode] = useState<Mode>("merge");
  const [files, setFiles] = useState<SelectedPdf[]>([]);
  const [preset, setPreset] = useState<ScanOption>("balanced");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [progress, setProgress] = useState<{done: number; total: number; attempt?: number; attempts?: number} | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const running = useRef<AbortController | null>(null);
  const url = useDownloadUrl(result);
  const isMerge = mode === "merge";

  const isOptimize = mode === "optimize";

  function clearOutcome() { setResult(null); setError(""); setNotice(""); }
  function select(newFiles: File[]) {
    if (running.current || !newFiles.length) return;
    clearOutcome();
    const mapped = newFiles.map(file => ({id: crypto.randomUUID(), file}));
    try {
      if (!isMerge && mapped.length !== 1) throw new Error("Choose one PDF at a time.");
      const next = isMerge ? [...files, ...mapped] : mapped;
      validateFiles(next.map(item => item.file));
      setFiles(next);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not add these files.");
    }
  }

  async function run() {
    if (running.current || files.length < (isMerge ? 2 : 1)) return;
    clearOutcome();
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    setProgress(null);

    try {
      const originals = files.map(item => item.file);
      const { signal } = controller;
      if (isMerge) {
        setProgress({done: 0, total: originals.length});
        const bytes = await runMerge(originals, done => setProgress({done, total: originals.length}), signal);
        setResult({blob: new Blob([bytes], {type: "application/pdf"}), filename: "merged.pdf"});
      } else if (isOptimize) {
        const original = originals[0];
        const bytes = await runOptimize(original, (done, total) => setProgress({done, total}), signal);
        if (!bytes.length || bytes.length >= original.size) {
          setNotice("No savings from optimizing embedded images. Keep the original.");
        } else {
          setResult({
            blob: new Blob([bytes], {type: "application/pdf"}),
            filename: original.name.replace(/\.pdf$/i, "-optimized.pdf"),
            before: original.size,
          });
        }
      } else {
        const original = originals[0];
        const strictLimit = preset === "under-one-mib" || preset === "under-five-mb";
        const limit = preset === "under-five-mb" ? FIVE_MB : ONE_MIB;
        const limitLabel = limit === FIVE_MB ? "5 MB" : "1 MiB";
        if (strictLimit && original.size < limit) {
          setNotice(`Already under ${limitLabel}: your original is ${original.size.toLocaleString()} bytes. No compression needed.`);
          return;
        }
        const { compressScan } = await import("@/lib/pdf/compress");
        let bytes: Awaited<ReturnType<typeof compressScan>>;
        if (strictLimit) {
          const result = await compressUnderLimit(limit, (settings, attempt, attempts) => {
            setProgress(null);
            return compressScan(original, settings,
              (done, total) => setProgress({done, total, attempt, attempts}), signal);
          }, signal);
          if (!("output" in result)) {
            setNotice(`Couldn't get under ${limitLabel}. The smallest result was ${result.smallestBytes.toLocaleString()} bytes. No file was created for download. If your upload allows multiple PDFs, try splitting the document.`);
            return;
          }
          bytes = result.output;
        } else {
          bytes = await compressScan(original, scanPresets[preset], (done, total) => setProgress({done, total}), signal);
        }
        if (bytes.byteLength >= original.size) {
          const nextStep = preset === "maximum"
            ? "Keep the original. This is already the strongest setting."
            : "Keep the original or try Maximum compression.";
          setNotice(`No savings: the original is ${formatBytes(original.size)} and the compressed copy would be ${formatBytes(bytes.byteLength)}. ${nextStep}`);
        } else {
          setResult({
            blob: new Blob([new Uint8Array(bytes)], {type: "application/pdf"}),
            filename: original.name.replace(/\.pdf$/i, "-compressed.pdf"),
            before: original.size,
            limitLabel: strictLimit ? limitLabel : undefined,
          });
        }
      }
    } catch (problem) {
      if (controller.signal.aborted) setNotice("Cancelled. Your original files are unchanged.");
      else setError(problem instanceof Error ? problem.message : "The PDF could not be processed.");
    } finally {
      running.current = null;
      setBusy(false);
      setProgress(null);
    }
  }

  return <main className="mx-auto max-w-3xl px-4 py-8 sm:px-8 sm:py-14">
    <header className="mb-7 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-4xl font-bold tracking-tight">PDF Magic</h1>
        <p className="mt-2 text-muted-foreground">Merge PDFs, optimize images or shrink scans without uploading them.</p>
      </div>
      <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-2 text-sm font-medium">
        <ShieldCheck className="size-4" aria-hidden="true"/> On this device
      </span>
    </header>
    <section aria-label="PDF tools" className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6">
      <div role="group" aria-label="PDF operation" className="mb-6 grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-xl bg-muted p-1.5">
        {(["merge", "optimize", "compress"] as const).map(value => {
          const Icon = value === "merge" ? FileStack : value === "optimize" ? FileDown : ScanLine;
          return <Button key={value} variant={mode === value ? "default" : "ghost"} disabled={busy}
            aria-pressed={mode === value} className="px-2" onClick={() => {
              if (mode !== value) { setMode(value); setFiles([]); clearOutcome(); }
            }}>
            <Icon aria-hidden="true" />{value === "merge" ? "Merge PDFs" : value === "optimize" ? "Optimize PDF" : "Compress scans"}
          </Button>;
        })}
      </div>
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold">{isMerge ? "Combine PDFs in order" : isOptimize ? "Shrink embedded images" : "Make a scan smaller"}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{isMerge
            ? "Add two or more PDFs and arrange them in the order you want."
            : isOptimize ? "Keeps text and vector lines sharp. Images may lose detail. Editing invalidates digital signatures. For a strict size limit, use Compress scans."
            : "This makes each page an image. Searchable text, links, forms and digital signatures won’t carry over."}</p>
        </div>
        <FileDrop multiple={isMerge} onSelect={select} disabled={busy}/>
        <FileList items={files} reorder={isMerge} disabled={busy}
          onMove={(i, next) => { setFiles(items => moveItem(items, i, next)); clearOutcome(); }}
          onRemove={id => { setFiles(items => items.filter(item => item.id !== id)); clearOutcome(); }}/>
        {mode === "compress" && <div className="space-y-1">
          <label htmlFor="quality" className="block text-sm font-semibold">Output quality</label>
          <select id="quality" value={preset} disabled={busy} aria-describedby={preset === "maximum" || preset === "under-one-mib" || preset === "under-five-mb" ? "quality-note" : undefined}
            onChange={e => { setPreset(e.target.value as ScanOption); clearOutcome(); }}
            className="min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm sm:w-auto">
            {Object.entries(scanPresets).map(([key, value]) => <option key={key} value={key}>{value.label} ({value.dpi} dpi max)</option>)}
            <option value="under-five-mb">Under 5 MB (color)</option>
            <option value="under-one-mib">Under 1 MiB</option>
          </select>
          {preset === "maximum" && <p id="quality-note" className="text-sm text-muted-foreground">Fine print may be harder to read. Check the output before sharing it.</p>}
          {preset === "under-five-mb" && <p id="quality-note" className="text-sm text-muted-foreground">Keeps color and adjusts quality until the PDF is below 5,000,000 bytes. Check fine print afterward.</p>}
          {preset === "under-one-mib" && <p id="quality-note" className="text-sm text-muted-foreground">Tries lower quality as needed. Downloads only below 1,048,576 bytes. Check fine print afterward.</p>}
        </div>}
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={busy || files.length < (isMerge ? 2 : 1)} onClick={() => void run()}>
            {isMerge ? "Merge files" : isOptimize ? "Optimize images" : "Compress PDF"}
          </Button>
          {busy && <Button variant="outline" onClick={() => running.current?.abort()}>Cancel</Button>}
        </div>
        <div role="status">
          {busy && <>
            <p className="mb-1 text-sm">{progress
              ? `${isMerge ? "Files" : isOptimize ? "Images" : "Pages"} processed: ${progress.done} of ${progress.total}${progress.attempt ? ` · Pass ${progress.attempt} of ${progress.attempts}` : ""}`
              : "Preparing PDF…"}</p>
            <progress className="w-full accent-primary" aria-label="PDF progress" max={progress?.total} value={progress?.done}/>
          </>}
          {notice && <p className="rounded-xl bg-muted p-3 text-sm">{notice}</p>}
          {result && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted p-3">
            <div>
              <p className="font-semibold">Your PDF is ready</p>
              <p className="text-sm text-muted-foreground">{result.before === undefined ? formatBytes(result.blob.size)
                : `${formatBytes(result.before)} to ${formatBytes(result.blob.size)} · ${((1 - result.blob.size / result.before) * 100).toFixed(1)}% smaller`}</p>
              {result.limitLabel && <p className="text-sm text-muted-foreground">{result.blob.size.toLocaleString()} bytes · Under {result.limitLabel}</p>}
            </div>
            {url && <a className={buttonVariants()} href={url} download={result.filename}><Download aria-hidden="true" />Download PDF</a>}
          </div>}
        </div>
        {error && <p role="alert" className="rounded-xl border border-red-600/60 p-3 text-sm">{error}</p>}
      </div>
    </section>
    <p className="mt-4 text-sm text-muted-foreground">Your original files stay unchanged.</p>
  </main>;
}
