import { expect, test, type Page } from "@playwright/test";
import { PDFArray, PDFDocument } from "pdf-lib";
import { readFile } from "node:fs/promises";

async function fixture(name: string, width: number) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([width, 600]);
  page.drawText(name, {x: 48, y: 400});
  const buffer = Buffer.from(await pdf.save());
  return {name, mimeType: "application/pdf", buffer};
}

async function download(page: Page) {
  const [file] = await Promise.all([
    page.waitForEvent("download"), page.getByRole("link", { name: "Download PDF" }).click(),
  ]);
  const path = await file.path();
  if (!path) throw new Error("Download did not save");
  const bytes = await readFile(path);
  return {name: file.suggestedFilename(), bytes, pdf: await PDFDocument.load(bytes)};
}

test("merges downloaded pages in the selected order without external requests", async ({page}) => {
  const outside: string[] = [];
  page.context().on("request", request => {
    if (/^https?:/.test(request.url()) && (!request.url().startsWith("http://localhost:4173/") || request.method() !== "GET")) outside.push(request.url());
  });
  await page.goto("/");
  await page.getByTestId("pdf-input").setInputFiles([await fixture("first.pdf", 310), await fixture("second.pdf", 410)]);
  await page.getByRole("button", {name: "Move second.pdf up"}).click();
  await page.getByRole("button", {name: "Merge files"}).click();
  const result = await download(page);
  expect(result.name).toBe("merged.pdf");
  expect(result.pdf.getPages().map(p => p.getWidth())).toEqual([410, 310]);
  expect(outside).toEqual([]);
});

test("compresses a scan on a phone viewport with no upload", async ({page}) => {
  const unexpected: string[] = [];
  page.context().on("request", request => {
    if (/^https?:/.test(request.url()) &&
        (!request.url().startsWith("http://localhost:4173/") || request.method() !== "GET")) unexpected.push(request.url());
  });
  await page.setViewportSize({width: 360, height: 800});
  await page.goto("/");
  await page.getByRole("tab", {name: "Compress PDF"}).click();
  // A real image-backed PDF, encoded with the browser canvas.
  const jpg = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 2400;
    canvas.height = 3200;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 2400, 3200);
    ctx.fillStyle = "#0967ac";
    for (let y = 140; y < 3000; y += 70) ctx.fillText("Sample scan text", 160, y);
    for (let y = 4; y < 3200; y += 8) for (let x = 4; x < 2400; x += 8) ctx.fillRect(x, y, 1, 1);
    return canvas.toDataURL("image/jpeg", 1).split(",")[1];
  });
  const original = await PDFDocument.create();
  const image = await original.embedJpg(Buffer.from(jpg, "base64"));
  original.addPage([450, 600]).drawImage(image, {x: 0, y: 0, width: 450, height: 600});
  original.addPage([450, 600]).drawImage(image, {x: 0, y: 0, width: 450, height: 600});
  // Pad a valid PDF with an unused stream so even the largest target runs compression.
  original.context.register(original.context.stream(new Uint8Array(10_000_000)));
  const input = Buffer.from(await original.save());
  expect(input.byteLength).toBeGreaterThan(10_000_000);
  await page.getByTestId("pdf-input").setInputFiles({name: "sample.pdf", mimeType: "application/pdf", buffer: input});
  await expect(page.getByLabel("Compression mode")).toHaveValue("smart");
  const target = page.getByLabel("Target file size");
  await expect(target).toHaveValue("5");
  await expect(target.locator("option")).toHaveText(["Under 1 MB", "Under 2 MB", "Under 5 MB", "Under 10 MB"]);
  for (const mb of [5, 1, 2, 10]) {
    await target.selectOption(String(mb));
    await expect(page.getByRole("link", {name: "Download PDF"})).toHaveCount(0);
    await page.getByRole("button", {name: "Compress PDF"}).click();
    await expect(page.getByRole("alert")).toContainText("removes searchable text");
    await expect(page.getByRole("link", {name: "Download PDF"})).toHaveCount(0);
    if (mb === 5) {
      await page.getByRole("button", {name: "Cancel"}).click();
      await expect(page.getByRole("alert")).toHaveCount(0);
      await page.getByRole("button", {name: "Compress PDF"}).click();
    }
    await page.getByRole("button", {name: "Flatten and compress"}).click();
    await expect(page.getByText(`bytes · Under ${mb} MB`)).toBeVisible();
    const result = await download(page);
    expect(result.name).toBe("sample-compressed.pdf");
    expect(result.bytes.byteLength).toBeLessThan(mb * 1_000_000);
    expect(result.pdf.getPages().map(p => p.getSize())).toEqual([{width: 450, height: 600}, {width: 450, height: 600}]);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  expect(unexpected).toEqual([]);
});

test("recovers from invalid input and skips files already below the selected size", async ({page}) => {
  await page.goto("/");
  await page.getByRole("tab", {name: "Compress PDF"}).click();
  await page.getByLabel("Target file size").selectOption("1");
  const input = page.getByTestId("pdf-input");
  await input.setInputFiles({name: "bad.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(1_000_000)});
  await page.getByRole("button", {name: "Compress PDF"}).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await input.setInputFiles(await fixture("tiny.pdf", 310));
  await page.getByRole("button", {name: "Compress PDF"}).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText(/Already under 1 MB/)).toBeVisible();
  await expect(page.getByRole("link", {name: "Download PDF"})).toHaveCount(0);
});

test("optimizes a shared image without changing text or line drawing instructions", async ({page}) => {
  await page.goto("/");
  await page.getByRole("tab", {name: "Compress PDF"}).click();
  const pdf = await PDFDocument.create();
  const jpeg = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1800;
    canvas.height = 600;
    const ctx = canvas.getContext("2d")!;
    // High-frequency color detail makes the source exceed 1 MB at quality 1.
    const pixels = ctx.createImageData(canvas.width, canvas.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      pixels.data[i] = (i * 13) % 251;
      pixels.data[i + 1] = (i * 31) % 253;
      pixels.data[i + 2] = (i * 47) % 255;
      pixels.data[i + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
    return canvas.toDataURL("image/jpeg", 1).split(",")[1];
  });
  const image = await pdf.embedJpg(Uint8Array.from(Buffer.from(jpeg, "base64")));
  for (const label of ["First", "Second"]) {
    const sheet = pdf.addPage();
    sheet.drawText(label, {x: 30, y: 650});
    sheet.drawLine({start: {x: 30, y: 630}, end: {x: 300, y: 630}});
    sheet.drawImage(image, {x: 30, y: 200, width: 450, height: 150});
  }
  const buffer = Buffer.from(await pdf.save());
  expect(buffer.length).toBeGreaterThan(1_000_000);
  await page.getByLabel("Target file size").selectOption("1");
  const source = await PDFDocument.load(buffer);
  await page.getByTestId("pdf-input").setInputFiles({name: "mixed.pdf", mimeType: "application/pdf", buffer});
  await page.getByRole("button", {name: "Compress PDF"}).click();
  const result = await download(page);
  expect(result.name).toBe("mixed-optimized.pdf");
  expect(result.bytes.length).toBeLessThan(1_000_000);
  await expect(page.getByText(/bytes · Under 1 MB/)).toBeVisible();
  expect(result.bytes.length).toBeLessThan(buffer.length);
  expect(result.pdf.context.lookup(image.ref)?.toString()).toContain("/Width 1400");
  for (const sheet of source.getPages()) {
    const contents = sheet.node.Contents() as PDFArray;
    expect(result.pdf.context.lookup(sheet.ref)?.toString()).toBe(sheet.node.toString());
    for (const ref of contents.asArray()) {
      expect(result.pdf.context.lookup(ref)?.toString()).toBe(source.context.lookup(ref)?.toString());
    }
  }
  await page.getByLabel("Compression mode").selectOption("preserve");
  await expect(page.getByLabel("Target file size")).toHaveCount(0);
  await expect(page.getByRole("link", {name: "Download PDF"})).toHaveCount(0);
  await page.getByRole("button", {name: "Compress PDF"}).click();
  expect((await download(page)).name).toBe("mixed-optimized.pdf");
  await page.getByTestId("pdf-input").setInputFiles(await fixture("text.pdf", 400));
  await page.getByRole("button", {name: "Compress PDF"}).click();
  await expect(page.getByText(/No savings from optimizing/)).toBeVisible();
  await expect(page.getByRole("link", {name: "Download PDF"})).toHaveCount(0);
});

test("keyboard navigation keeps files until a different tool is activated", async ({page}) => {
  await page.goto("/");
  await page.getByTestId("pdf-input").setInputFiles(await fixture("notes.pdf", 400));
  await page.getByRole("tab", {name: "Merge PDFs"}).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", {name: "Compress PDF"})).toBeFocused();
  await expect(page.getByText("notes.pdf")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tabpanel", {name: "Compress PDF"})).toBeVisible();
  await expect(page.getByText("notes.pdf")).toHaveCount(0);
});
