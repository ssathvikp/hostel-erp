import { PAYMENT_MODES } from "@/types";

/** What a person records by hand. Salaries also name who was paid. */
export const EXPENSE_CATEGORIES = [
  "rent",
  "salary",
  "groceries",
  "electricity",
  "water",
  "gas",
  "internet",
  "repairs",
  "cleaning",
  "supplies",
  "taxes",
  "other",
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** Reports add payments to vendors, which are recorded on their complaints. */
export type SpendingCategory = ExpenseCategory | "vendor_jobs";

export const EXPENSE_CATEGORY_LABELS: Record<SpendingCategory, string> = {
  rent: "Building rent",
  salary: "Salaries",
  groceries: "Groceries",
  electricity: "Electricity",
  water: "Water",
  gas: "Gas",
  internet: "Internet and phone",
  repairs: "Repairs",
  cleaning: "Cleaning",
  supplies: "Supplies",
  taxes: "Taxes and licences",
  other: "Other",
  vendor_jobs: "Vendors, for complaints",
};

export const EXPENSE_MODES = [...PAYMENT_MODES, "cheque"] as const;
export type ExpenseMode = (typeof EXPENSE_MODES)[number];
