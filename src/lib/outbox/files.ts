import "server-only";

import { describeError, logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

const BATCH = 200;

/**
 * Removes files the database has queued: Storage files can only be deleted
 * through its API. Run by the daily job. A file already gone counts as done.
 */
export async function deleteQueuedFiles(): Promise<{ deleted: number; failed: number }> {
  const admin = createAdminClient();
  const report = { deleted: 0, failed: 0 };
  const { data, error } = await admin
    .from("file_deletions")
    .select("id, bucket, path, attempts")
    // One that keeps failing must not hold up the rest.
    .order("attempts")
    .order("created_at")
    .limit(BATCH);
  if (error) throw error;

  for (const bucket of new Set(data.map((row) => row.bucket))) {
    const rows = data.filter((row) => row.bucket === bucket);
    const removed = await admin.storage.from(bucket).remove(rows.map((row) => row.path));
    if (removed.error) {
      logger.error("Queued files were not deleted", { error: describeError(removed.error) });
      report.failed += rows.length;
      for (const row of rows) {
        await admin
          .from("file_deletions")
          .update({ attempts: row.attempts + 1 })
          .eq("id", row.id);
      }
      continue;
    }
    const done = await admin
      .from("file_deletions")
      .delete()
      .in(
        "id",
        rows.map((row) => row.id),
      );
    if (done.error) throw done.error;
    report.deleted += rows.length;
  }
  return report;
}
