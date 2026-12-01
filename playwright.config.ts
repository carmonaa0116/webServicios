import { defineConfig } from "@playwright/test";

// E2E contra el build de producción (`pnpm build` antes). Los tests de la fase 1a solo usan
// peticiones HTTP; los de navegador (con axe) llegan en fases posteriores.
const PUERTO = 3100;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://127.0.0.1:${PUERTO}`,
  },
  webServer: {
    command: `pnpm exec next start --port ${PUERTO} --hostname 127.0.0.1`,
    url: `http://127.0.0.1:${PUERTO}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
