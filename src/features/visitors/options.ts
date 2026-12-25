export const VISITOR_PURPOSES = [
  "family",
  "friend",
  "enquiry",
  "delivery",
  "work",
  "other",
] as const;
export type VisitorPurpose = (typeof VISITOR_PURPOSES)[number];

export const VISITOR_PURPOSE_LABELS: Record<VisitorPurpose, string> = {
  family: "Family",
  friend: "Friend",
  enquiry: "Asking about a bed",
  delivery: "Delivery",
  work: "Repair or other work",
  other: "Other",
};
