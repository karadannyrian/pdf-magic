import { PDFDocument } from "pdf-lib";

export async function mergePdfs(
  sources: readonly {name: string; arrayBuffer(): Promise<ArrayBuffer>}[],
  onProgress: (done: number) => void = () => {},
) {
  if (sources.length < 2) throw new Error("Choose at least two PDFs.");
  const merged = await PDFDocument.create();
  for (const [index, file] of sources.entries()) {
    try {
      const source = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
      if (!source.getPageCount()) throw new Error("No pages");
      for (const page of await merged.copyPages(source, source.getPageIndices())) merged.addPage(page);
    } catch (error) {
      if (error instanceof Error && /encrypted/i.test(error.message)) {
        throw new Error(`“${file.name}” is password-protected. Unlock a copy and try again.`);
      }
      throw new Error(`Could not read “${file.name}”. Check that it opens as a PDF.`);
    }
    onProgress(index + 1);
  }
  return merged.save();
}
