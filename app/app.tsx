import { useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Info, Download, FileDown, FileStack, ShieldCheck } from "lucide-react";
import { FileDrop } from "@/components/file-drop";
import { FileList, type SelectedPdf } from "@/components/file-list";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { formatBytes, moveItem, validateFiles } from "@/lib/pdf/files";
import { bytesFor, compressUnderLimit, targetsMB, type TargetMB } from "@/lib/pdf/size-target";
import { runMerge, runOptimize } from "@/lib/pdf/run-worker";

type Mode = "merge" | "compress";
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
  const [target, setTarget] = useState<TargetMB>(5);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [progress, setProgress] = useState<{done: number; total: number; attempt?: number; attempts?: number} | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const running = useRef<AbortController | null>(null);
  const url = useDownloadUrl(result);
  const isMerge = mode === "merge";

  const [smart, setSmart] = useState(true);
  const [confirmFlatten, setConfirmFlatten] = useState(false);

  function clearOutcome() { setConfirmFlatten(false); setResult(null); setError(""); setNotice(""); }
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

  async function run(flatten = false) {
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
      } else if (!flatten) {
        const original = originals[0];
        const limit = bytesFor(target);
        if (smart && original.size < limit) {
          setNotice(`Already under ${target} MB. Your original is ${original.size.toLocaleString()} bytes. No compression needed.`);
          return;
        }
        const bytes = await runOptimize(original, (done, total) => setProgress({done, total}), signal);
        signal.throwIfAborted();
        const smaller = bytes.length > 0 && bytes.length < original.size;
        if (smart && (!smaller || bytes.length >= limit)) {
          setConfirmFlatten(true);
          return;
        }
        if (!smaller) {
          setNotice("No savings from optimizing embedded images. Keep the original.");
          return;
        }
        setResult({
          blob: new Blob([bytes], {type: "application/pdf"}),
          filename: original.name.replace(/\.pdf$/i, "-optimized.pdf"),
          before: original.size,
          limitLabel: smart ? `${target} MB` : undefined,
        });
      } else {
        // Render the original to avoid applying JPEG compression twice.
        const original = originals[0];
        const limitLabel = `${target} MB`;
        const { compressScan } = await import("@/lib/pdf/compress");
        const result = await compressUnderLimit(target, (settings, attempt, attempts) => {
          setProgress(null);
          return compressScan(original, settings,
            (done, total) => setProgress({done, total, attempt, attempts}), signal);
        }, signal);
        if (!("output" in result)) {
          setNotice(`Couldn't get under ${limitLabel}. The smallest result was ${result.smallestBytes.toLocaleString()} bytes. No download was created. Try splitting the document if your upload allows multiple PDFs.`);
          return;
        }
        setResult({
          blob: new Blob([new Uint8Array(result.output)], {type: "application/pdf"}),
          filename: original.name.replace(/\.pdf$/i, "-compressed.pdf"),
          before: original.size,
          limitLabel,
        });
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
        <p className="mt-2 text-muted-foreground">Merge or compress PDFs without uploading them.</p>
      </div>
      <Badge variant="secondary" className="gap-1.5 rounded-full px-3 py-1.5 text-accent-foreground">
        <ShieldCheck className="size-4" aria-hidden="true"/> On this device
      </Badge>
    </header>
    <Card role="region" aria-label="PDF tools" className="p-3 sm:p-6">
      <Tabs value={mode} activationMode="manual" className="gap-6" onValueChange={value => {
        setMode(value as Mode);
        setFiles([]);
        clearOutcome();
      }}>
        <TabsList aria-label="PDF operation" className="grid w-full grid-cols-2 gap-1 p-1 group-data-[orientation=horizontal]/tabs:h-auto">
          {([
            { value: "merge", Icon: FileStack, label: "Merge PDFs", short: "Merge" },
            { value: "compress", Icon: FileDown, label: "Compress PDF", short: "Compress" },
          ] as const).map(({ value, Icon, label, short }) => {
            return <TabsTrigger aria-label={label} key={value} value={value} disabled={busy}
              className="min-h-11 min-w-0 flex-col px-1 py-2 text-xs whitespace-normal text-foreground sm:flex-row sm:text-sm">
              <Icon aria-hidden="true" />
              <span className="sm:hidden">{short}</span>
              <span className="hidden sm:inline">{label}</span>
            </TabsTrigger>;
          })}
        </TabsList>
        <TabsContent key={mode} value={mode}>
          <CardHeader className="mb-4 px-0">
            <CardTitle role="heading" aria-level={2} className="text-xl">{isMerge ? "Combine PDFs in order" : "Make a PDF smaller"}</CardTitle>
            <CardDescription>{isMerge
              ? "Add two or more PDFs and arrange them in the order you want."
              : "Compress one PDF on this device. Editing invalidates digital signatures."}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 px-0">
            <FileDrop multiple={isMerge} onSelect={select} disabled={busy}/>
            <FileList items={files} reorder={isMerge} disabled={busy}
              onMove={(i, next) => { setFiles(items => moveItem(items, i, next)); clearOutcome(); }}
              onRemove={id => { setFiles(items => items.filter(item => item.id !== id)); clearOutcome(); }}/>
            {!isMerge && <div className="grid gap-4 sm:grid-cols-2">
              <Field className="gap-2">
                <FieldLabel htmlFor="strategy">Compression mode</FieldLabel>
                <NativeSelect id="strategy" value={smart ? "smart" : "preserve"} disabled={busy}
                  aria-describedby="strategy-note" className="h-11"
                  onChange={e => { setSmart(e.target.value === "smart"); clearOutcome(); }}>
                  <NativeSelectOption value="smart">Smart compression</NativeSelectOption>
                  <NativeSelectOption value="preserve">Preserve text</NativeSelectOption>
                </NativeSelect>
                <FieldDescription id="strategy-note">
                  {smart ? "Recommended. Optimizes images first and asks before turning pages into images."
                    : "Only compresses embedded images. Text and vector lines stay sharp. File size may vary."}
                </FieldDescription>
              </Field>
              {smart && <Field className="gap-2">
                <FieldLabel htmlFor="target">Target file size</FieldLabel>
                <NativeSelect id="target" value={target} disabled={busy} aria-describedby="target-note"
                  onChange={e => { setTarget(Number(e.target.value) as TargetMB); clearOutcome(); }}
                  className="h-11">
                  {targetsMB.map(mb => <NativeSelectOption key={mb} value={mb}>Under {mb} MB</NativeSelectOption>)}
                </NativeSelect>
                <FieldDescription id="target-note">
                  Keeps color. Downloads must be below {bytesFor(target).toLocaleString()} bytes.
                </FieldDescription>
              </Field>}
            </div>}
            {confirmFlatten ? <Alert>
              <CircleAlert aria-hidden="true" />
              <AlertDescription className="gap-3">
                <p>Optimizing images couldn’t get this PDF under {target} MB. Turning each page into a color image removes searchable text, links and interactive forms. Fine print may blur.</p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => setConfirmFlatten(false)}>Cancel</Button>
                  <Button onClick={() => void run(true)}>Flatten and compress</Button>
                </div>
              </AlertDescription>
            </Alert> : (
              <div className="flex flex-wrap items-center gap-2">
                <Button disabled={busy || files.length < (isMerge ? 2 : 1)} onClick={() => void run()}>
                  {busy && <Spinner aria-hidden="true" />}
                  {isMerge ? "Merge files" : "Compress PDF"}
                </Button>
                {busy && <Button variant="outline" onClick={() => running.current?.abort()}>Cancel</Button>}
              </div>
            )}
            <div role="status" className="empty:hidden">
              {busy && <>
                <p className="mb-1 text-sm">{progress
                  ? `${isMerge ? "Files" : progress.attempt ? "Pages" : "Images"} processed: ${progress.done} of ${progress.total}${progress.attempt ? ` · Pass ${progress.attempt} of ${progress.attempts}` : ""}`
                  : "Preparing PDF…"}</p>
                <Progress aria-label="PDF progress" value={progress?.total ? 100 * progress.done / progress.total : null}/>
              </>}
              {notice && <Alert role="note" className="bg-muted">
                <Info aria-hidden="true" /><AlertDescription>{notice}</AlertDescription>
              </Alert>}
              {result && <Item variant="muted">
                <ItemMedia className="text-accent-foreground"><CircleCheck aria-hidden="true" /></ItemMedia>
                <ItemContent className="min-w-36">
                  <ItemTitle>Your PDF is ready</ItemTitle>
                  <ItemDescription>{result.before === undefined ? formatBytes(result.blob.size)
                    : `${formatBytes(result.before)} to ${formatBytes(result.blob.size)} · ${((1 - result.blob.size / result.before) * 100).toFixed(1)}% smaller`}</ItemDescription>
                  {result.limitLabel && <ItemDescription>{result.blob.size.toLocaleString()} bytes · Under {result.limitLabel}</ItemDescription>}
                </ItemContent>
                {url && <ItemActions><Button asChild>
                  <a href={url} download={result.filename}><Download aria-hidden="true" />Download PDF</a>
                </Button></ItemActions>}
              </Item>}
            </div>
            {error && <Alert variant="destructive">
              <CircleAlert aria-hidden="true" /><AlertDescription>{error}</AlertDescription>
            </Alert>}
          </CardContent>
        </TabsContent>
      </Tabs>
    </Card>
    <p className="mt-4 text-sm text-muted-foreground">Your original files stay unchanged.</p>
  </main>;
}
