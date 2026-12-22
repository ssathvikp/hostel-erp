import "server-only";

import type { createClient } from "@/lib/supabase/server";
import { todayIst } from "@/lib/validation";

import { NOTICE_BUCKET, type NoticeKind } from "./options";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface Notice {
  id: string;
  kind: NoticeKind;
  title: string;
  body: string | null;
  filePath: string | null;
  fileUrl: string | null;
  pinned: boolean;
  showUntil: string | null;
  createdAt: string;
  /** Past its last day: residents no longer see it. */
  expired: boolean;
}

/** An hour is long enough to read a menu, and short enough not to be passed around. */
const LINK_SECONDS = 60 * 60;

/** Short-lived links for notice files, by path. A file that cannot be signed is left out. */
export async function signNoticeFiles(
  storage: Supabase["storage"],
  paths: readonly string[],
): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  const { data, error } = await storage
    .from(NOTICE_BUCKET)
    .createSignedUrls([...paths], LINK_SECONDS);
  if (error) throw error;
  return new Map(
    data.flatMap((file) => (file.path && file.signedUrl ? [[file.path, file.signedUrl]] : [])),
  );
}

/** Notices still on the board, as residents see them: pinned first, then newest. */
export async function getNotices(supabase: Supabase, hostelId: string): Promise<Notice[]> {
  const { data, error } = await supabase
    .from("hostel_notices")
    .select("id, kind, title, body, file_path, pinned, show_until, created_at")
    .eq("hostel_id", hostelId)
    .is("removed_at", null)
    .order("pinned", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;

  const urls = await signNoticeFiles(
    supabase.storage,
    data.flatMap((row) => (row.file_path ? [row.file_path] : [])),
  );
  const today = todayIst();
  return data.map((row) => ({
    id: row.id,
    kind: row.kind as NoticeKind,
    title: row.title,
    body: row.body,
    filePath: row.file_path,
    fileUrl: row.file_path ? (urls.get(row.file_path) ?? null) : null,
    pinned: row.pinned,
    showUntil: row.show_until,
    createdAt: row.created_at,
    expired: row.show_until !== null && row.show_until < today,
  }));
}
