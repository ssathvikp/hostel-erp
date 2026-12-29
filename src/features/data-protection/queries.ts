import "server-only";

import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

export interface Mention {
  id: string;
  number: number;
  title: string;
}

const LIMIT = 200;
/** Where people type freely in a complaint. private.remove_mentions cleans the same. */
const TEXTS = ["title", "description", "area", "hold_reason", "resident_feedback"] as const;

/**
 * Complaints whose words may mean a resident. A name can be someone else's
 * too, so the owner picks which of these to clean when erasing.
 */
export async function getMentions(
  supabase: Client,
  hostelId: string,
  resident: { full_name: string; phone: string | null; alt_phone: string | null },
): Promise<Mention[]> {
  // The same words that private.remove_mentions takes out.
  const words = [...resident.full_name.trim().split(/\s+/), resident.phone, resident.alt_phone]
    .filter((word) => word !== null)
    .filter((word) => [...word].length >= 3);
  const found = new Map<string, Mention>();
  await Promise.all(
    words.map(async (word) => {
      const like = `%${word.replace(/[%_\\]/g, "\\$&")}%`;
      const complaints = () =>
        supabase
          .from("complaints")
          .select(
            `id, number, ${TEXTS.join(", ")}` as "id, number, title, description, area, hold_reason, resident_feedback",
          )
          .eq("hostel_id", hostelId)
          .order("number", { ascending: false })
          .limit(LIMIT);
      const [notes, ...texts] = await Promise.all([
        supabase
          .from("complaint_events")
          .select("note, complaints!inner(id, number, title)")
          .eq("hostel_id", hostelId)
          .ilike("note", like)
          .limit(LIMIT),
        ...TEXTS.map((column) => complaints().ilike(column, like)),
      ]);
      const failed = [notes, ...texts].find(({ error }) => error);
      if (failed) throw failed.error;
      // "Ravi", but not "Ravindra": the search above only narrowed it down.
      const whole = new RegExp(
        `(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`,
        "iu",
      );
      for (const row of texts.flatMap(({ data }) => data!)) {
        const { id, number, title } = row;
        if (TEXTS.some((column) => whole.test(row[column] ?? ""))) {
          found.set(id, { id, number, title });
        }
      }
      for (const { note, complaints: complaint } of notes.data!) {
        if (whole.test(note ?? "")) found.set(complaint.id, complaint);
      }
    }),
  );
  return [...found.values()].toSorted((a, b) => b.number - a.number);
}
