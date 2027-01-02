import { describe, expect, it } from "vitest";

import { checkLaunch, type Env } from "../../scripts/check-launch.mts";

const ready: Env = {
  NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
  NEXT_PUBLIC_SITE_URL: "https://hostel.example.com",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "public-key",
  SUPABASE_SERVICE_ROLE_KEY: "secret-key",
  ID_PROOF_HMAC_KEY: "a".repeat(64),
  CRON_SECRET: "b".repeat(32),
  LEGAL_BUSINESS_NAME: "x",
  LEGAL_BUSINESS_ADDRESS: "x",
  LEGAL_SUPPORT_EMAIL: "x",
  LEGAL_SUPPORT_PHONE: "x",
  LEGAL_GRIEVANCE_OFFICER: "x",
  LEGAL_GRIEVANCE_EMAIL: "x",
  LEGAL_JURISDICTION_CITY: "x",
};
const musts = (env: Env) =>
  checkLaunch(env)
    .filter((finding) => finding.level === "must")
    .map((finding) => finding.text)
    .join("\n");

describe("launch check", () => {
  it("passes a complete site, and only mentions what can wait", () => {
    expect(musts(ready)).toBe("");
    expect(checkLaunch(ready).length).toBeGreaterThan(0);
  });

  it("names everything an empty file lacks", () => {
    const text = musts({});
    for (const name of ["NEXT_PUBLIC_SITE_URL", "SUPABASE_SERVICE_ROLE_KEY", "CRON_SECRET"]) {
      expect(text).toContain(name);
    }
  });

  it.each<[string, Env]>([
    ["a local address", { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" }],
    ["an address without https", { NEXT_PUBLIC_SITE_URL: "http://hostel.example.com" }],
    ["a secret key given to browsers", { NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_secret_abc" }],
    ["the same key twice", { SUPABASE_SERVICE_ROLE_KEY: "public-key" }],
    ["test SMS", { SMS_PROVIDER: "log" }],
    ["diagnostics", { ENABLE_DIAGNOSTICS: "1" }],
    ["half a notification key", { VAPID_PUBLIC_KEY: "x" }],
  ])("refuses %s", (_what, change) => {
    expect(musts({ ...ready, ...change })).not.toBe("");
  });

  it("never prints a value", () => {
    const secret = "sb_secret_do-not-print";
    const all = checkLaunch({
      ...ready,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: secret,
      CRON_SECRET: "abc",
    });
    expect(JSON.stringify(all)).not.toContain("do-not-print");
  });
});
