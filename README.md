# PDF Magic

A local web app for merging PDFs and shrinking scanned PDFs. Documents are held in browser memory, never uploaded, and never saved by the app. Only an explicit download saves the output to disk.

## Run locally

Use Node.js 22.12+ (22.x) or Node.js 24+ and npm.

```sh
npm ci
npm run dev
```

Open the localhost URL shown in the terminal (normally `http://localhost:5173`). Vite serves the app files on loopback only. There is no application backend, account, API, database, analytics, or deployment configuration. npm needs network access to install dependencies; the app uses locally bundled dependencies and assets at runtime.

## Tools

- **Merge PDFs:** Add 2–30 files, use the move buttons to set the order, and download one PDF. Pages are copied without rasterizing; don't rely on document-level features such as bookmarks, interactive forms or digital signatures being preserved.
- **Compress scans:** Choose one scan (up to 200 pages) and a quality preset. **Maximum compression** drops to up to 72 dpi and uses stronger JPEG compression; check that fine print remains readable. Compression rasterizes each page, so searchable text, clickable links, forms and digital signatures do not carry over. Prefer the original for text-heavy documents. If the result is not smaller, the app tells you to keep the original. The optional **Under 1 MiB** preset tries progressively lower quality and offers a download only if the finished PDF is strictly below 1,048,576 bytes. It leaves a file already under the limit alone and reports if no attempt fits.
- Jobs support up to 100 MiB of input. Memory usage depends on page content and device; try smaller batches if needed. Password-protected files are not supported.

## Structure

- `app/`: entry point, workflow state and theme.
- `components/`: reusable upload/file queue and shadcn-style UI primitives.
- `lib/pdf/`: pure file helpers, pdf-lib merge in a dedicated worker, and PDF.js rendering/rebuild for scan compression. PDF.js parses in its own worker; the browser renders and encodes pages one at a time.
- `scripts/`: copy local PDF.js assets for dev/build.
- `tests/`: unit and browser regression tests.

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

If testing with an existing Chromium binary, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to its path.
