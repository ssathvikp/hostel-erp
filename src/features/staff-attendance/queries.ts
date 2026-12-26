import "server-only";

import type { StaffJob } from "@/features/staff/options";
import type { createClient } from "@/lib/supabase/server";

import type { AttendanceStatus } from "./options";
import type { AttendanceMark, MonthPerson } from "./summary";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface AttendanceRow {
  id: string;
  name: string;
  job: StaffJob;
  status: AttendanceStatus | null;
  note: string | null;
  markedBy: string | null;
  markedAt: string | null;
}

/** Everyone employed on `day`, with their mark. For owner and staff: no pay, no phone. */
export async function getAttendanceSheet(
  supabase: Supabase,
  hostelId: string,
  day: string,
): Promise<AttendanceRow[]> {
  const { data, error } = await supabase.rpc("staff_attendance_sheet", {
    p_hostel_id: hostelId,
    p_day: day,
  });
  if (error) throw error;
  // The generated types do not know that an unmarked person has no mark.
  return data.map((row) => ({
    id: row.staff_record_id,
    name: row.full_name,
    job: row.job as StaffJob,
    status: row.status as AttendanceStatus | null,
    note: row.note as string | null,
    markedBy: row.marked_by_name as string | null,
    markedAt: row.marked_at as string | null,
  }));
}

/** A whole month for everyone who worked in it. Owner only, checked by the database. */
export async function getAttendanceMonth(
  supabase: Supabase,
  hostelId: string,
  month: string,
): Promise<MonthPerson[]> {
  const { data, error } = await supabase.rpc("staff_attendance_month", {
    p_hostel_id: hostelId,
    p_month: month,
  });
  if (error) throw error;
  return data.map((row) => ({
    id: row.staff_record_id,
    name: row.full_name,
    job: row.job,
    joinedOn: row.joined_on,
    leftOn: row.left_on as string | null,
    marks: row.marks as unknown as Record<string, AttendanceMark>,
  }));
}
