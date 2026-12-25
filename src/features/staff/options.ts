export const STAFF_JOBS = [
  "manager",
  "warden",
  "cook",
  "cleaner",
  "security",
  "maintenance",
  "accountant",
  "other",
] as const;
export type StaffJob = (typeof STAFF_JOBS)[number];

export const STAFF_JOB_LABELS: Record<StaffJob, string> = {
  manager: "Manager",
  warden: "Warden",
  cook: "Cook",
  cleaner: "Cleaner",
  security: "Security",
  maintenance: "Maintenance",
  accountant: "Accountant",
  other: "Other",
};

export const STAFF_JOB_OPTIONS = STAFF_JOBS.map((job) => ({
  value: job,
  label: STAFF_JOB_LABELS[job],
}));
