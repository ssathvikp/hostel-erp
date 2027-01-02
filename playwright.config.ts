import { existsSync } from "node:fs";

import { defineConfig, devices } from "@playwright/test";
import { generateVAPIDKeys } from "web-push";

// Test helpers create fixtures with the local Supabase keys from .env.local.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// A port of its own: whatever else runs on 3000 (this app's dev server, or
// another project) is never tested by mistake.
const PORT = Number(process.env.E2E_PORT ?? 3100);
const ORIGIN = `http://localhost:${PORT}`;

/**
 * Browser tests against a production build and the local Supabase stack.
 * Run with `npm run test:e2e` after `npm run db:start` and `npm run env:local`.
 */
const vapid = generateVAPIDKeys();

export default defineConfig({
  testDir: "tests/e2e",
  // Turns charging on for the run, because billing.spec.ts tests it.
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  // Each worker drives a browser against one shared production server; past
  // about four, a laptop runs out of headroom and form submits time out.
  workers: process.env.CI ? undefined : 4,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  // Server actions round-trip through a production build and local Supabase;
  // 10s absorbs a slow machine running both device projects in parallel.
  expect: { timeout: 10_000 },
  use: {
    baseURL: ORIGIN,
    trace: "retain-on-failure",
    // A resident's first visit asks for a language, over the whole page. Every
    // browser here has already answered; the test of that question starts empty.
    storageState: {
      cookies: [
        {
          name: "home_language",
          value: "en",
          domain: "localhost",
          path: "/",
          expires: -1,
          httpOnly: false,
          secure: false,
          sameSite: "Lax",
        },
      ],
      origins: [],
    },
  },
  projects: [
    { name: "desktop", testIgnore: /free\.spec/, use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", testIgnore: /free\.spec/, use: { ...devices["Pixel 7"] } },
    // "Free for everyone" is one switch for the whole database, so these run
    // alone, after everything that needs it off.
    {
      name: "free",
      testMatch: /free\.spec/,
      dependencies: ["desktop", "mobile"],
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer: {
    // CI builds in an earlier step; locally, build first so tests see current code.
    command: process.env.CI
      ? `npm run start -- -p ${PORT}`
      : `npm run build && npm run start -- -p ${PORT}`,
    url: `${ORIGIN}/login`,
    reuseExistingServer: !process.env.CI,
    // Turns on /diagnostics/error, which throws on purpose (E9-T5).
    // The keys show the notifications switch. Fresh ones each run: no phone knows them.
    env: {
      ENABLE_DIAGNOSTICS: "1",
      NEXT_PUBLIC_SITE_URL: ORIGIN,
      VAPID_PUBLIC_KEY: vapid.publicKey,
      VAPID_PRIVATE_KEY: vapid.privateKey,
    },
    timeout: 300_000,
  },
});
