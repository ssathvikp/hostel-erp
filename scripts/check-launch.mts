/**
 * Checks the settings of a live site before launch. Reads a file, prints what
 * is missing or unsafe, and sends nothing anywhere. Values are never printed.
 *
 * Usage: npm run check:launch -- .env.production
 */
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseEnv } from "node:util";

export type Env = Record<string, string | undefined>;
export interface Finding {
  level: "must" | "later";
  text: string;
}

const LOCAL = /localhost|127\.0\.0\.1|\[::1\]|\.local(?:host)?(?:[:/]|$)/;
const HEX_64 = /^[0-9a-f]{64}$/i;

export function checkLaunch(env: Env): Finding[] {
  const found: Finding[] = [];
  const must = (text: string) => found.push({ level: "must", text });
  const later = (text: string) => found.push({ level: "later", text });
  const has = (name: string) => Boolean(env[name]?.trim());

  for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SITE_URL"]) {
    if (!has(name)) must(`${name} is empty.`);
    else if (LOCAL.test(env[name]!)) must(`${name} points at this computer, not the internet.`);
    else if (!env[name]!.startsWith("https://")) must(`${name} must start with https://.`);
  }
  for (const name of ["NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) {
    if (!has(name)) must(`${name} is empty.`);
  }
  if (
    has("SUPABASE_SERVICE_ROLE_KEY") &&
    env.SUPABASE_SERVICE_ROLE_KEY === env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    must("The secret and the public Supabase keys are the same. One is in the wrong place.");
  }
  if (env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.startsWith("sb_secret_")) {
    must("NEXT_PUBLIC_SUPABASE_ANON_KEY holds a secret key, and every visitor would receive it.");
  }
  if (!HEX_64.test(env.ID_PROOF_HMAC_KEY ?? "")) {
    must("ID_PROOF_HMAC_KEY must be 64 random hex characters.");
  }
  if (!has("CRON_SECRET")) {
    must("CRON_SECRET is empty, so reminders, emails and file clean-up never run.");
  } else if (env.CRON_SECRET!.length < 16) {
    must("CRON_SECRET is too short. Use at least 16 random characters.");
  }
  if (has("ENABLE_DIAGNOSTICS")) must("ENABLE_DIAGNOSTICS must not be set on a live site.");
  if (env.SMS_PROVIDER === "log") must("SMS_PROVIDER=log is for testing. Leave it empty for now.");

  const legal = [
    "LEGAL_BUSINESS_NAME",
    "LEGAL_BUSINESS_ADDRESS",
    "LEGAL_SUPPORT_EMAIL",
    "LEGAL_SUPPORT_PHONE",
    "LEGAL_GRIEVANCE_OFFICER",
    "LEGAL_GRIEVANCE_EMAIL",
    "LEGAL_JURISDICTION_CITY",
  ].filter((name) => !has(name));
  if (legal.length > 0) must(`The legal pages show "to be added" for: ${legal.join(", ")}.`);

  const vapid = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"].filter(has).length;
  if (vapid === 1) must("Only one of the two VAPID keys is set. Phone notifications need both.");
  if (vapid === 0) later("Phone notifications are off until the VAPID keys are set (free).");
  if (has("RESEND_API_KEY") !== has("EMAIL_FROM")) {
    must("RESEND_API_KEY and EMAIL_FROM work together. Set both or neither.");
  } else if (!has("RESEND_API_KEY")) {
    later("The app's own emails to owners wait until RESEND_API_KEY and EMAIL_FROM are set.");
  }
  if (env.SMS_PROVIDER === "msg91") {
    for (const name of [
      "MSG91_AUTH_KEY",
      "MSG91_TEMPLATE_RESIDENT_CODE",
      "MSG91_TEMPLATE_COMPLAINT_UPDATE",
    ]) {
      if (!has(name)) must(`SMS_PROVIDER is msg91, but ${name} is empty.`);
    }
  } else if (!has("SMS_PROVIDER")) {
    later("SMS is off. Messages still reach residents' own pages.");
  }
  if (has("PAYMENT_KEYS_ENCRYPTION_KEY") && !HEX_64.test(env.PAYMENT_KEYS_ENCRYPTION_KEY!)) {
    must("PAYMENT_KEYS_ENCRYPTION_KEY must be 64 random hex characters.");
  }
  return found;
}

function main() {
  const file = process.argv[2] ?? ".env.production";
  if (!existsSync(file)) {
    console.error(`${file} does not exist. Give the file with the live site's settings.`);
    process.exit(2);
  }
  const found = checkLaunch(parseEnv(readFileSync(file, "utf8")));
  const must = found.filter((finding) => finding.level === "must");
  for (const { text } of must) console.log(`FIX    ${text}`);
  for (const { text } of found.filter((f) => f.level === "later")) console.log(`LATER  ${text}`);
  console.log(
    must.length === 0
      ? "\nThe settings are ready for launch."
      : `\n${must.length} ${must.length === 1 ? "thing" : "things"} to fix before launch.`,
  );
  process.exit(must.length === 0 ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
