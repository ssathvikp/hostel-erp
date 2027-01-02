/**
 * Saves a full copy of the live data to this computer: the database, people's
 * sign-ins and every uploaded file (docs/launch.md). It only reads.
 *
 * Usage: npm run backup                 the linked Supabase project
 *        npm run backup -- --local      the local stack, to try it out
 *        npm run backup -- --env FILE   settings file (default .env.production)
 *
 * The copy holds residents' personal data. Keep it somewhere private.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseEnv } from "node:util";

import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const local = args.includes("--local");
const envAt = args.indexOf("--env");
const envFile = envAt >= 0 ? args[envAt + 1] : local ? ".env.local" : ".env.production";

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

if (!envFile || !existsSync(envFile)) stop(`${envFile} does not exist.`);
const env = parseEnv(await readFile(envFile, "utf8"));
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) stop(`${envFile} has no Supabase address or secret key.`);

const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)[:/]?/.test(url);
if (isLocal !== local) {
  stop(
    local ? `${envFile} is not the local stack.` : `${envFile} is the local stack. Add --local.`,
  );
}
if (!local) {
  // The database and the files must come from the same project.
  const ref = existsSync("supabase/.temp/project-ref")
    ? (await readFile("supabase/.temp/project-ref", "utf8")).trim()
    : "";
  if (!ref) stop("Link the project first: npx supabase link --project-ref <ref>");
  if (new URL(url).hostname !== `${ref}.supabase.co`) {
    stop("The linked Supabase project is not the one in the settings file.");
  }
}

const stamp = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
const folder = path.join("backups", `${local ? "local-" : ""}${stamp}`);
await mkdir(folder, { recursive: true });

const cli = path.join("node_modules", "supabase", "dist", "supabase.js");
for (const [name, flags] of [
  ["roles.sql", ["--role-only"]],
  ["schema.sql", []],
  ["data.sql", ["--data-only", "--use-copy"]],
] as const) {
  const file = path.join(folder, name);
  const command = ["supabase", "db", "dump", local ? "--local" : "--linked", "--file", file];
  const result = spawnSync(
    existsSync(cli) ? process.execPath : "npx",
    existsSync(cli) ? [cli, ...command.slice(1), ...flags] : [...command, ...flags],
    { stdio: ["ignore", "ignore", "inherit"], shell: !existsSync(cli) },
  );
  if (result.status !== 0) stop(`Could not save ${name}. This backup is not complete.`);
  if ((await stat(file)).size === 0) stop(`${name} is empty. This backup is not complete.`);
  console.log(`Saved ${name}`);
}

const storage = createClient(url, key, { auth: { persistSession: false } }).storage;

async function* filesIn(bucket: string, prefix = ""): AsyncGenerator<string> {
  const size = 1000;
  for (let offset = 0; ; offset += size) {
    const { data, error } = await storage
      .from(bucket)
      .list(prefix, { limit: size, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw error;
    for (const entry of data) {
      const at = prefix ? `${prefix}/${entry.name}` : entry.name;
      // A folder has no id.
      if (entry.id === null) yield* filesIn(bucket, at);
      else yield at;
    }
    if (data.length < size) return;
  }
}

const { data: buckets, error } = await storage.listBuckets();
if (error) stop(`Could not list the uploaded files: ${error.message}`);
let count = 0;
for (const { id } of buckets) {
  const root = path.resolve(folder, "files", id);
  for await (const name of filesIn(id)) {
    const target = path.resolve(root, name);
    if (!target.startsWith(root + path.sep)) stop(`Unsafe file name in ${id}.`);
    const { data, error: failed } = await storage.from(id).download(name);
    if (failed) stop(`Could not save a file from ${id}: ${failed.message}`);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, Buffer.from(await data.arrayBuffer()));
    count += 1;
  }
}
console.log(`Saved ${count} uploaded files`);
await writeFile(path.join(folder, "COMPLETE"), `${new Date().toISOString()}\n`);
console.log(`\nBackup finished: ${folder}\nIt holds personal data. Keep it somewhere private.`);
