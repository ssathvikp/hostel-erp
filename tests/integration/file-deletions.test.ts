import { randomUUID } from "node:crypto";

import { afterAll, expect, it } from "vitest";

import { deleteQueuedFiles } from "@/lib/outbox/files";

import { createUserFactory } from "../support/supabase";

/** The daily job that removes screenshots the database has queued. */
const { admin } = createUserFactory();
const path = `${randomUUID()}/${randomUUID()}/proof.png`;

afterAll(async () => {
  await admin.from("file_deletions").delete().eq("path", path);
  await admin.storage.from("payment-proofs").remove([path]);
});

it("deletes a queued file, and takes one already gone as done", async () => {
  const png = Buffer.from("89504e470d0a1a0a", "hex");
  const bucket = admin.storage.from("payment-proofs");
  expect((await bucket.upload(path, png, { contentType: "image/png" })).error).toBeNull();
  const queue = () => admin.from("file_deletions").insert({ bucket: "payment-proofs", path });
  const left = () => admin.from("file_deletions").select("id").eq("path", path);

  await queue();
  expect((await deleteQueuedFiles()).deleted).toBeGreaterThan(0);
  expect((await bucket.download(path)).error).not.toBeNull();
  expect((await left()).data).toEqual([]);

  await queue();
  expect((await deleteQueuedFiles()).failed).toBe(0);
  expect((await left()).data).toEqual([]);
});
