import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";

const key = PDFName.of;
const maxPixels = 16_000_000;

// Bound inflated streams even if the PDF misstates the image dimensions.
async function inflate(bytes: Uint8Array, limit: number) {
  const reader = new Blob([new Uint8Array(bytes)]).stream()
    .pipeThrough(new DecompressionStream("deflate")).getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      return;
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

async function optimizeImage(image: PDFRawStream) {
  const dict = image.dict;
  const field = (name: string) => dict.lookup(key(name))?.toString();
  const width = Number(field("Width"));
  const height = Number(field("Height"));
  const pixels = width * height;
  if (![width, height].every(n => Number.isInteger(n) && n > 0 && n <= 16384)
    || pixels > maxPixels || image.contents.length < 4096
    || field("ColorSpace") !== "/DeviceRGB" || field("BitsPerComponent") !== "8"
    || ["Mask", "SMask", "ImageMask", "Decode", "F", "Alternates"].some(k => dict.has(key(k)))) return;

  // Accept plain RGB samples or JPEG data, optionally wrapped in Flate.
  const filters = field("Filter")?.replace(/[\s\[\]]/g, "") ?? "";
  if (!["", "/FlateDecode", "/DCTDecode", "/FlateDecode/DCTDecode"].includes(filters)) return;
  const params = field("DecodeParms");
  if (params && !/^\[ null <<\s*\/Quality \d+\s*>> \]$/.test(params)) return;
  const jpeg = filters.endsWith("/DCTDecode");
  const bytes = filters.startsWith("/FlateDecode")
    ? await inflate(image.contents, jpeg ? 32_000_000 : pixels * 3) : image.contents;
  if (!bytes) return;

  let bitmap: ImageBitmap;
  if (jpeg) {
    bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], {type: "image/jpeg"}),
      {imageOrientation: "none", colorSpaceConversion: "none"});
  } else {
    if (bytes.length !== pixels * 3) return;
    const raw = new ImageData(width, height);
    for (let i = 0, j = 0; i < bytes.length; i += 3, j += 4) {
      raw.data[j] = bytes[i];
      raw.data[j + 1] = bytes[i + 1];
      raw.data[j + 2] = bytes[i + 2];
      raw.data[j + 3] = 255;
    }
    bitmap = await createImageBitmap(raw);
  }
  try {
    if (bitmap.width !== width || bitmap.height !== height) return;
    const scale = Math.min(1, 1400 / Math.max(width, height));
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await canvas.convertToBlob({type: "image/jpeg", quality: 0.52});
    if (blob.type !== "image/jpeg" || blob.size >= image.contents.length) return;
    const next = dict.clone();
    next.set(key("Filter"), key("DCTDecode"));
    next.delete(key("DecodeParms"));
    next.set(key("Width"), dict.context.obj(canvas.width));
    next.set(key("Height"), dict.context.obj(canvas.height));
    return PDFRawStream.of(next, new Uint8Array(await blob.arrayBuffer()));
  } finally {
    bitmap.close();
  }
}

self.onmessage = async ({data}: MessageEvent<File>) => {
  try {
    const pdf = await PDFDocument.load(await data.arrayBuffer(), {updateMetadata: false});
    const images = pdf.context.enumerateIndirectObjects().filter(([, object]) =>
      object instanceof PDFRawStream && object.dict.get(key("Subtype")) === key("Image"));
    let changed = 0;
    for (const [index, [ref, image]] of images.entries()) {
      if (!(image instanceof PDFRawStream)) continue;
      // Keep undecodable images and replace shared images only once at their original reference.
      const replacement = await optimizeImage(image).catch(() => undefined);
      if (replacement) {
        pdf.context.assign(ref, replacement);
        changed++;
      }
      self.postMessage({done: index + 1, total: images.length});
    }
    const bytes = changed ? await pdf.save({updateFieldAppearances: false}) : new Uint8Array();
    self.postMessage({bytes}, {transfer: [bytes.buffer]});
  } catch (error) {
    self.postMessage({error: error instanceof Error ? error.message : "Could not optimize this PDF."});
  }
};
