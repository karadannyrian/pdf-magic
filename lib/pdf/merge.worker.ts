import { mergePdfs } from "./merge";

self.onmessage = async ({data}: MessageEvent<File[]>) => {
  try {
    const bytes = await mergePdfs(data, done => self.postMessage({ done, total: data.length }));
    self.postMessage({ bytes }, { transfer: [bytes.buffer] });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "The PDFs could not be merged." });
  }
};
