import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${String(PORT)}`;

/**
 * E2E sur le build de production (CSP réelle, sans les assouplissements du mode dev),
 * en viewport mobile et desktop. Si `E2E_BASE_URL` est fourni (stack Compose en CI),
 * aucun serveur n'est lancé.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // En CI, pas de rapport HTML : les titres de ses étapes donnent les valeurs saisies
  // (`Fill "<mot de passe>"`) et les artefacts sont publics. Voir l'étape « Résultats sans
  // secret » de `e2e.yml`.
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL,
    locale: "fr-FR",
    colorScheme: "dark",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `pnpm build && pnpm start --port ${String(PORT)}`,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
      },
});
