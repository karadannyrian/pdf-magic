import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { MAX_BYTES, formatBytes, moveItem, validateFiles } from "../lib/pdf/files";
import { mergePdfs } from "../lib/pdf/merge";

async function fixture(name: string, dimensions: [number, number][]) {
  const doc = await PDFDocument.create();
  for (const size of dimensions) doc.addPage(size).drawText(name);
  const buffer = new Uint8Array(await doc.save()).buffer;
  return {name, arrayBuffer: async () => buffer};
}

describe("merge", () => {
  it("preserves page order, size and count", async () => {
    const a = await fixture("a.pdf", [[300, 500], [400, 600]]);
    const b = await fixture("b.pdf", [[500, 700]]);
    const progress: number[] = [];
    const pdf = await PDFDocument.load(await mergePdfs([b, a], n => progress.push(n)));
    expect(pdf.getPages().map(page => page.getSize())).toEqual([
      {width: 500, height: 700}, {width: 300, height: 500}, {width: 400, height: 600},
    ]);
    expect(progress).toEqual([1, 2]);
  });
  it("rejects missing files", async () => {
    await expect(mergePdfs([])).rejects.toThrow("at least two");
  });
  it("reports which PDF was invalid", async () => {
    const a = await fixture("a.pdf", [[300, 500]]);
    await expect(mergePdfs([a, {name: "bad.pdf", arrayBuffer: async () => new ArrayBuffer(0)}]))
      .rejects.toThrow("bad.pdf");
  });
});

describe("file queue", () => {
  it("reorders without mutation", () => {
    const input = ["a", "b", "c"];
    expect(moveItem(input, 2, 0)).toEqual(["c", "a", "b"]);
    expect(input).toEqual(["a", "b", "c"]);
    expect(moveItem(input, 0, -1)).toBe(input);
  });
  it("enforces extension, nonempty, count, and total byte limits", () => {
    expect(() => validateFiles([{name: "x.PDF", size: MAX_BYTES}])).not.toThrow();
    for (const entries of [
      [{name: "x.txt", size: 1}], [{name: "x.pdf", size: 0}],
      Array.from({length: 31}, () => ({name: "x.pdf", size: 1})),
      [{name: "x.pdf", size: MAX_BYTES}, {name: "y.pdf", size: 1}],
    ]) expect(() => validateFiles(entries)).toThrow();
  });
  it("formats bytes for the file list", () => {
    expect(formatBytes(99)).toBe("99 B");
    expect(formatBytes(1024)).toBe("1.0 KiB");
    expect(formatBytes(2 ** 20)).toBe("1.0 MiB");
  });
});
