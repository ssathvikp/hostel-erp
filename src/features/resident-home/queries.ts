import "server-only";

import type { Meal, MenuItem } from "@/features/mess/options";
import type { NoticeKind } from "@/features/notices/options";
import { signNoticeFiles } from "@/features/notices/queries";
import type { ResidentComplaint } from "@/features/resident-complaints/queries";
import { isResidentToken } from "@/features/resident-complaints/tokens";
import type { ResidentRent } from "@/features/upi/components/RentPanel";
import { isPastLastPage } from "@/lib/pagination";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";

export interface HomeNotice {
  id: string;
  kind: NoticeKind;
  title: string;
  body: string | null;
  filePath: string | null;
  fileUrl: string | null;
  pinned: boolean;
  createdAt: string;
}

export interface HomeQuery {
  id: string;
  question: string;
  answer: string | null;
  created_at: string;
  answered_at: string | null;
}

export interface ResidentHome {
  resident_name: string;
  hostel_name: string;
  room_number: string;
  bed_label: string;
  since: string;
  reporting: boolean;
  rent: ResidentRent;
  notices: HomeNotice[];
  categories: { id: string; name: string }[];
  complaints: ResidentComplaint[];
  queries: HomeQuery[];
  /** The privacy notice the resident agreed to last, if any. */
  consent_version: string | null;
  /** The weekly menu. */
  meals: MenuItem[];
  /** Meals from tomorrow on that the resident will not eat. */
  skipping: { day: string; meal: Meal }[];
}

/**
 * Everything on a resident's page, or null for a link that does not work.
 * Residents have no account, so this uses the service role; the database
 * checks the link on every call.
 */
export async function getResidentHome(token: string): Promise<ResidentHome | null> {
  if (!isResidentToken(token)) return null;
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("resident_home", { p_token: token });
  if (error) throw error;
  if (!data) return null;

  const home = data as unknown as Omit<ResidentHome, "notices"> & {
    notices: {
      id: string;
      kind: NoticeKind;
      title: string;
      body: string | null;
      file_path: string | null;
      pinned: boolean;
      created_at: string;
    }[];
  };
  const urls = await signNoticeFiles(
    admin.storage,
    home.notices.flatMap((notice) => (notice.file_path ? [notice.file_path] : [])),
  );
  return {
    ...home,
    notices: home.notices.map(({ file_path, created_at, ...notice }) => ({
      ...notice,
      filePath: file_path,
      fileUrl: file_path ? (urls.get(file_path) ?? null) : null,
      createdAt: created_at,
    })),
  };
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** The resident's live personal link token, if one has been made. */
export async function getResidentLinkToken(
  supabase: Supabase,
  hostelId: string,
  residentId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("resident_links")
    .select("token")
    .eq("hostel_id", hostelId)
    .eq("resident_id", residentId)
    .is("revoked_at", null)
    .maybeSingle();
  if (error) throw error;
  return data?.token ?? null;
}

export const QUESTION_PAGE_SIZE = 20;

export interface StaffQuestion {
  id: string;
  question: string;
  answer: string | null;
  answeredBy: string | null;
  answeredAt: string | null;
  createdAt: string;
  residentId: string;
  residentName: string;
  roomNumber: string | null;
}

/** Questions nobody has answered yet. */
export async function countWaitingQuestions(supabase: Supabase, hostelId: string) {
  const { count, error } = await supabase
    .from("resident_queries")
    .select("id", { count: "exact", head: true })
    .eq("hostel_id", hostelId)
    .is("answer", null);
  if (error) throw error;
  return count ?? 0;
}

/** Residents' questions for staff; null when the page is past the end. */
export async function getQuestions(
  supabase: Supabase,
  hostelId: string,
  { answered, page }: { answered: boolean; page: number },
): Promise<{ rows: StaffQuestion[]; total: number } | null> {
  const from = (page - 1) * QUESTION_PAGE_SIZE;
  let query = supabase
    .from("resident_queries")
    .select(
      "id, question, answer, answered_by_name, answered_at, created_at, resident_id, residents(full_name), rooms(room_number)",
      { count: "exact" },
    )
    .eq("hostel_id", hostelId);
  // Waiting: oldest first, so nobody is forgotten. Answered: newest first.
  query = answered
    ? query.not("answer", "is", null).order("answered_at", { ascending: false })
    : query.is("answer", null).order("created_at", { ascending: true });
  const { data, error, count } = await query.order("id").range(from, from + QUESTION_PAGE_SIZE - 1);
  if (isPastLastPage(error)) return null;
  if (error) throw error;
  return {
    total: count ?? 0,
    rows: data.map((row) => ({
      id: row.id,
      question: row.question,
      answer: row.answer,
      answeredBy: row.answered_by_name,
      answeredAt: row.answered_at,
      createdAt: row.created_at,
      residentId: row.resident_id,
      residentName: row.residents?.full_name ?? "Resident",
      roomNumber: row.rooms?.room_number ?? null,
    })),
  };
}
