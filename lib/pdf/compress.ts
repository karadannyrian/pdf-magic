import { PDFDocument } from "pdf-lib";
import { AnnotationMode, getDocument, GlobalWorkerOptions, OPS, PasswordResponses } from "pdfjs-dist";
import workerURL from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { MAX_SCAN_PAGES, type ScanSettings } from "./files";

GlobalWorkerOptions.workerSrc = workerURL;

function encodeJpeg(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<ArrayBuffer>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) blob.arrayBuffer().then(resolve, reject);
      else reject(new Error("This browser could not encode a page."));
    }, "image/jpeg", quality);
  });
}

export async function compressScan(
  file: File, { dpi, quality, longEdge }: ScanSettings, progress: (done: number, total: number) => void, signal: AbortSignal,
) {
  const data = await file.arrayBuffer();
  signal.throwIfAborted();
  const assets = (path: string) => new URL(`${import.meta.env.BASE_URL}pdfjs/${path}/`, document.baseURI).href;
  const task = getDocument({
    data,
    cMapUrl: assets("cmaps"),
    cMapPacked: true,
    standardFontDataUrl: assets("standard_fonts"),
    wasmUrl: assets("wasm"),
    iccUrl: assets("iccs"),
    enableXfa: false,
    stopAtErrors: true,
  });
  let cleanup: Promise<void> | undefined;
  const close = () => cleanup ??= task.destroy().catch(() => {});
  const abortLoading = () => { void close(); };
  signal.addEventListener("abort", abortLoading, {once: true});
  task.onPassword = (respond: (password: Error) => void, reason: number) => {
    if (reason === PasswordResponses.NEED_PASSWORD) respond(new Error("This PDF is password-protected. Unlock a copy and retry."));
    else respond(new Error("The PDF password could not be verified."));
  };

  try {
    const source = await task.promise;
    signal.throwIfAborted();
    if (source.numPages === 0) throw new Error("This PDF has no pages.");
    if (source.numPages > MAX_SCAN_PAGES) throw new Error("Scan compression supports up to 200 pages per file.");
    const output = await PDFDocument.create();
    progress(0, source.numPages);

    for (let index = 1; index <= source.numPages; index++) {
      signal.throwIfAborted();
      const page = await source.getPage(index);
      signal.throwIfAborted();
      const points = page.getViewport({scale: 1});
      if (![points.width, points.height].every(value => Number.isFinite(value) && value > 0)) {
        throw new Error(`Invalid dimensions on page ${index}.`);
      }
      let edge = longEdge ?? 4096;
      if (longEdge) {
        // Pages assembled from many images often contain small receipt text.
        const { fnArray } = await page.getOperatorList();
        signal.throwIfAborted();
        const images = fnArray.filter(op => op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject);
        if (images.length >= 9) edge = Math.round(edge * 1.4);
      }
      const scale = Math.min(dpi / 72, edge / Math.max(points.width, points.height),
        Math.sqrt(8_000_000 / (points.width * points.height)));
      const viewport = page.getViewport({scale});
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));

      try {
        const render = page.render({
          canvas, viewport, background: "#ffffff", annotationMode: AnnotationMode.ENABLE,
        });
        const cancelRender = () => render.cancel();
        signal.addEventListener("abort", cancelRender, {once: true});
        try { await render.promise; }
        finally { signal.removeEventListener("abort", cancelRender); }
        signal.throwIfAborted();
        const jpeg = await encodeJpeg(canvas, quality);
        signal.throwIfAborted();
        const image = await output.embedJpg(jpeg);
        const outPage = output.addPage([points.width, points.height]);
        outPage.drawImage(image, {x: 0, y: 0, width: points.width, height: points.height});
        progress(index, source.numPages);
      } finally {
        canvas.width = canvas.height = 0;
        page.cleanup();
      }
    }
    const bytes = await output.save();
    signal.throwIfAborted();
    return bytes;
  } finally {
    signal.removeEventListener("abort", abortLoading);
    await close();
  }
}
