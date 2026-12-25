import "server-only";

import type { createClient } from "@/lib/supabase/server";

import type { Meal, MenuItem, NightStatus } from "./options";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export async function getMenu(supabase: Supabase, hostelId: string): Promise<MenuItem[]> {
  const { data, error } = await supabase
    .from("meal_menus")
    .select("weekday, meal, items")
    .eq("hostel_id", hostelId);
  if (error) throw error;
  return data as MenuItem[];
}

export interface MealCount {
  meal: Meal;
  items: string;
  expected: number;
  skipping: number;
  ate: number;
  missed: number;
}

/** Head counts for the meals served on a day. */
export async function getMealCounts(
  supabase: Supabase,
  hostelId: string,
  day: string,
): Promise<MealCount[]> {
  const { data, error } = await supabase.rpc("meal_counts", { p_hostel_id: hostelId, p_day: day });
  if (error) throw error;
  return data as MealCount[];
}

export interface SheetRow<Status> {
  residentId: string;
  name: string;
  room: string;
  bed: string;
  status: Status | null;
}

interface SheetResult {
  resident_id: string;
  full_name: string;
  room_number: string;
  bed_label: string;
  status: string | null;
}

const toSheet = <Status>(rows: SheetResult[]): SheetRow<Status>[] =>
  rows.map((row) => ({
    residentId: row.resident_id,
    name: row.full_name,
    room: row.room_number,
    bed: row.bed_label,
    status: row.status as Status | null,
  }));

export type MealStatus = "skipping" | "ate" | "missed";

/** Everyone with a bed on a day, and what is known about one meal. */
export async function getMealSheet(
  supabase: Supabase,
  hostelId: string,
  day: string,
  meal: Meal,
): Promise<SheetRow<MealStatus>[]> {
  const { data, error } = await supabase.rpc("meal_sheet", {
    p_hostel_id: hostelId,
    p_day: day,
    p_meal: meal,
  });
  if (error) throw error;
  return toSheet(data);
}

/** Everyone with a bed on a night, and whether they were in. */
export async function getNightSheet(
  supabase: Supabase,
  hostelId: string,
  night: string,
): Promise<SheetRow<NightStatus>[]> {
  const { data, error } = await supabase.rpc("night_sheet", {
    p_hostel_id: hostelId,
    p_night: night,
  });
  if (error) throw error;
  return toSheet(data);
}
