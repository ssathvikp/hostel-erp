import "server-only";

import type { Meal, MenuItem } from "@/features/mess/options";
import type { Letterhead } from "@/features/fees/components/InvoiceDocument";
import type { NoticeKind } from "@/features/notices/options";
import { signNoticeFiles } from "@/features/notices/queries";
import { requireOwnPhone } from "@/features/resident-accounts/session";
import type { ResidentComplaint } from "@/features/resident-complaints/queries";
import { isResidentToken } from "@/features/resident-complaints/tokens";
import type { ResidentRent } from "@/features/upi/components/RentPanel";
import type { HomePayment } from "./receipts";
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
  /** A reply from the office they have not opened. Says nothing about the owner. */
  office_unread: boolean;
  /** They have chosen the PIN that opens their messages to the owner. */
  pin_set: boolean;
  /** The day they said they leave, until they do. */
  leaving: { id: string; leave_on: string; confirmed: boolean } | null;
  /** The privacy notice the resident agreed to last, if any. */
  consent_version: string | null;
  /** The weekly menu. */
  meals: MenuItem[];
  /** Meals from tomorrow on that the resident will not eat. */
  skipping: { day: string; meal: Meal }[];
}

/**
 * Everything on a resident's page, or null for a link that does not work.
 * Residents are not users of the sign-in service, so this uses the service
 * role; the database checks the link or the session on every call.
 */
export async function getResidentHome(token: string): Promise<ResidentHome | null> {
  if (!isResidentToken(token)) return null;
  await requireOwnPhone(token);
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

export interface HomeReceipts {
  resident_name: string;
  room_number: string;
  bed_label: string;
  hostel: Letterhead;
  /** Received payments, oldest first. */
  payments: HomePayment[];
}

/** What the resident has paid, or null for a link that does not work. */
export async function getHomeReceipts(token: string): Promise<HomeReceipts | null> {
  if (!isResidentToken(token)) return null;
  await requireOwnPhone(token);
  const { data, error } = await createAdminClient().rpc("resident_home_receipts", {
    p_token: token,
  });
  if (error) throw error;
  return data as unknown as HomeReceipts | null;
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
