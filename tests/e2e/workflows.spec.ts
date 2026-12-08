import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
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
  await page.getByRole("button", {name: "Compress scans"}).click();
  // A real image-backed PDF, encoded with the browser canvas.
  const jpg = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 2400;
    canvas.height = 3200;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 2400, 3200);
    ctx.fillStyle = "#444";
    for (let y = 140; y < 3000; y += 70) ctx.fillText("Sample scan text", 160, y);
    for (let y = 4; y < 3200; y += 8) for (let x = 4; x < 2400; x += 8) ctx.fillRect(x, y, 1, 1);
    return canvas.toDataURL("image/jpeg", 1).split(",")[1];
  });
  const original = await PDFDocument.create();
  const image = await original.embedJpg(Buffer.from(jpg, "base64"));
  original.addPage([450, 600]).drawImage(image, {x: 0, y: 0, width: 450, height: 600});
  original.addPage([450, 600]).drawImage(image, {x: 0, y: 0, width: 450, height: 600});
  // Give the fixture enough document metadata to ensure the cap mode
  // exercises compression instead of the already-small bypass.
  original.setSubject("scan fixture ".repeat(50000));
  const input = Buffer.from(await original.save());
  expect(input.byteLength).toBeGreaterThan(1024 ** 2);
  await page.getByTestId("pdf-input").setInputFiles({name: "sample.pdf", mimeType: "application/pdf", buffer: input});
  await page.getByLabel("Output quality").selectOption("small");
  await page.getByRole("button", {name: "Compress PDF"}).click();
  await expect(page.getByText(/% smaller/)).toBeVisible();
  const result = await download(page);
  expect(result.name).toBe("sample-compressed.pdf");
  expect(result.pdf.getPages().map(p => p.getSize())).toEqual([{width: 450, height: 600}, {width: 450, height: 600}]);
  expect(result.bytes.byteLength).toBeLessThan(input.byteLength);

  await page.getByLabel("Output quality").selectOption("maximum");
  await expect(page.getByText(/Fine print may be harder to read/)).toBeVisible();
  await page.getByRole("button", {name: "Compress PDF"}).click();
  const maximum = await download(page);
  expect(maximum.pdf.getPages().map(p => p.getSize())).toEqual(result.pdf.getPages().map(p => p.getSize()));
  expect(maximum.bytes.byteLength).toBeLessThan(result.bytes.byteLength * 0.75);
  await page.getByLabel("Output quality").selectOption("under-one-mib");
  await page.getByRole("button", {name: "Compress PDF"}).click();
  await expect(page.getByText(/bytes · Under 1 MiB/)).toBeVisible();
  const capped = await download(page);
  expect(capped.bytes.byteLength).toBeLessThan(1024 ** 2);
  expect(capped.pdf.getPageCount()).toBe(original.getPageCount());
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  expect(unexpected).toEqual([]);
});

test("does not offer a larger scan output, and errors recover", async ({page}) => {
  await page.goto("/");
  await page.getByRole("button", {name: "Compress scans"}).click();
  await page.getByTestId("pdf-input").setInputFiles({name: "bad.pdf", mimeType: "application/pdf", buffer: Buffer.from("invalid")});
  await page.getByRole("button", {name: "Compress PDF"}).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByTestId("pdf-input").setInputFiles(await fixture("tiny.pdf", 310));
  await page.getByRole("button", {name: "Compress PDF"}).click();
  await expect(page.getByText(/No savings/)).toBeVisible();
  await expect(page.getByRole("link", {name: "Download PDF"})).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText(/try Maximum compression/)).toBeVisible();
  await page.getByLabel("Output quality").selectOption("maximum");
  await page.getByRole("button", {name: "Compress PDF"}).click();
  await expect(page.getByText(/already the strongest setting/)).toBeVisible();
  await expect(page.getByRole("link", {name: "Download PDF"})).toHaveCount(0);
});

test("leaves a file already under the strict cap alone", async ({page}) => {
  await page.goto("/");
  await page.getByRole("button", {name: "Compress scans"}).click();
  await expect(page.getByLabel("Output quality")).toHaveValue("balanced");
  await page.getByLabel("Output quality").selectOption("under-one-mib");
  await page.getByTestId("pdf-input").setInputFiles(await fixture("tiny.pdf", 310));
  await page.getByRole("button", {name: "Compress PDF"}).click();
  await expect(page.getByText(/Already under 1 MiB/)).toBeVisible();
  await expect(page.getByRole("link", {name: "Download PDF"})).toHaveCount(0);
});
