import { FORM_FILE_MAX_BYTES } from "@/lib/uploads";
import type { SelectOption } from "@/components/ui";
import { GENDERS, type Gender, type ResidentStatus } from "@/types";

export const GENDER_LABELS: Record<Gender, string> = {
  male: "Male",
  female: "Female",
  other: "Other",
};

export const GENDER_OPTIONS: readonly SelectOption[] = GENDERS.map((gender) => ({
  value: gender,
  label: GENDER_LABELS[gender],
}));

/** Shown only for people who are not staying; the rest need no label. */
export const NOT_STAYING_LABELS: Partial<Record<ResidentStatus, string>> = {
  vacated: "Left",
  blocked: "Blocked",
};

/** Accepted ID proof uploads (E5-T7). */
export const ID_PROOF_MAX_BYTES = FORM_FILE_MAX_BYTES;
