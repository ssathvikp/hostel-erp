import "server-only";

import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

export interface Mention {
  id: string;
  number: number;
  title: string;
}

const LIMIT = 200;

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
          .select("id, number, title, description")
          .eq("hostel_id", hostelId)
          .order("number", { ascending: false })
          .limit(LIMIT);
      const [titles, descriptions, notes] = await Promise.all([
        complaints().ilike("title", like),
        complaints().ilike("description", like),
        supabase
          .from("complaint_events")
          .select("note, complaints!inner(id, number, title)")
          .eq("hostel_id", hostelId)
          .ilike("note", like)
          .limit(LIMIT),
      ]);
      const error = titles.error ?? descriptions.error ?? notes.error;
      if (error) throw error;
      // "Ravi", but not "Ravindra": the search above only narrowed it down.
      const whole = new RegExp(
        `(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`,
        "iu",
      );
      for (const row of [...titles.data!, ...descriptions.data!]) {
        const { id, number, title, description } = row;
        if (whole.test(`${title} ${description ?? ""}`)) found.set(id, { id, number, title });
      }
      for (const { note, complaints: complaint } of notes.data!) {
        if (whole.test(note ?? "")) found.set(complaint.id, complaint);
      }
    }),
  );
  return [...found.values()].toSorted((a, b) => b.number - a.number);
}
