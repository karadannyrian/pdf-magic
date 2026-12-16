import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  use: {
    baseURL: "http://localhost:4173",
    ...devices["Desktop Chrome"],
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined },
  },
  webServer: {
    command: process.env.CF_PREVIEW === "1" ? "npm run preview:cf" : "npm run preview",
    url: "http://localhost:4173",
    reuseExistingServer: false,
  },
});
