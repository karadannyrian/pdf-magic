# PDF Magic

A local web app for merging PDFs, optimizing embedded images and shrinking scans. Documents are held in browser memory, never uploaded, and never saved by the app. Only an explicit download saves the output to disk.

## Run locally

Use Node.js 22.12+ (22.x) or Node.js 24+ and npm.

```sh
npm ci
npm run dev
```

Open the localhost URL shown in the terminal (normally `http://localhost:5173`). Vite serves the app files on loopback only. There is no application backend, account, API, database, or analytics. npm needs network access to install dependencies; the app uses locally bundled dependencies and assets at runtime.

## Deploy to Cloudflare Workers

This is an assets-only Worker. Wrangler serves `dist/` at the site root. PDF operations run in the browser. No server code, storage bindings or runtime secrets are required.

### GitHub automatic deployments

In Cloudflare **Workers & Pages**, create a Worker by importing the GitHub repository. Use these Workers Builds settings.

| Setting | Value |
| --- | --- |
| Worker name | `pdf-magic` (must match `wrangler.jsonc`) |
| Production branch | `main` |
| Root directory | Repository root |
| Build command | `npm run build` |
| Deploy command | `npm run deploy` |
| Node version | 24 (pinned in `.node-version`) |

Keep automatic dependency installation enabled. Deploy after merging the configuration into the production branch. Check the workers.dev URL with a sample PDF before connecting a custom domain. Later pushes to the production branch trigger new builds.

### Local checks and manual releases

Run `npm ci`, then `npm run check:cf` to build and dry-run the deployment. Run `npm run preview:cf` to serve that build locally on port 4173. For automated checks, stop the preview first and run `CF_PREVIEW=1 npm run test:e2e` with Chromium installed.

For a manual production release, authenticate with `npx wrangler login`, then run `npm run build && npm run deploy`. The deploy command publishes the current contents of `dist/`. Keep private files outside `public/` and `dist/`.

## Tools

- **Merge PDFs:** Add 2–30 files, use the move buttons to set the order, and download one PDF. Pages are copied without rasterizing; don't rely on document-level features such as bookmarks, interactive forms or digital signatures being preserved.
- **Optimize PDF** rewrites eligible embedded RGB images as smaller JPEGs (up to 1,400 pixels on the long edge). Existing text and vector graphics stay intact. Text inside photos can still lose detail. The browser skips unsupported images, including masked images and custom color spaces. This mode has no size guarantee. Editing invalidates digital signatures.
- **Compress scans:** Choose one scan (up to 200 pages) and a quality preset. **Maximum compression** drops to up to 72 dpi and uses stronger JPEG compression; check that fine print remains readable. Compression rasterizes each page, so searchable text, clickable links, forms and digital signatures do not carry over. Prefer the original for text-heavy documents. If the result is not smaller, the app tells you to keep the original. The optional **Under 1 MiB** preset tries progressively lower quality and offers a download only if the finished PDF is strictly below 1,048,576 bytes. It leaves a file already under the limit alone and reports if no attempt fits.
- **Under 5 MB (color)** keeps color and retries with lower JPEG quality and resolution. It allows extra detail for pages with many images and offers a download only below 5,000,000 bytes. As with all scan presets, check the flattened copy for legibility.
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
