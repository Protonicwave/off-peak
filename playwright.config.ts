import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/browser",
  use: { baseURL: "http://localhost:4173", channel: "chrome", timezoneId: "America/New_York" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 900 } } },
    { name: "phone", use: { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true } },
  ],
  webServer: { command: "pnpm build && pnpm vite preview --port 4173 --strictPort", url: "http://localhost:4173" },
});
