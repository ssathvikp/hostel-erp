export interface NavItem {
  label: string;
  href: string;
}

/** A section with its own tab at the bottom of a phone. */
export interface TabItem extends NavItem {
  /** The tab's name, short enough for six to share a small phone. */
  tab: string;
  /** An SVG path on a 24px grid. */
  icon: string;
  /** Other sections the tab stands for. */
  also?: readonly string[];
}

export interface NavGroup {
  /** None for the first and last, which stand by themselves. */
  title?: string;
  items: readonly (NavItem | TabItem)[];
}

/** Primary navigation, in sidebar order. */
export const NAV_GROUPS: readonly NavGroup[] = [
  {
    items: [
      {
        label: "Dashboard",
        href: "/dashboard",
        tab: "Home",
        icon: "M3 11.25 12 3.75l9 7.5M5.25 9.75V20.25h4.5v-6h4.5v6h4.5V9.75",
      },
    ],
  },
  {
    title: "Beds",
    items: [
      {
        label: "Residents",
        href: "/residents",
        tab: "Residents",
        icon: "M12 11.25a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5ZM4.5 20.25a7.5 7.5 0 0 1 15 0",
      },
      { label: "Rooms & beds", href: "/rooms" },
      { label: "Occupancy", href: "/occupancy" },
      { label: "Enquiries", href: "/enquiries" },
    ],
  },
  {
    title: "Money",
    items: [
      {
        label: "Fees",
        href: "/fees",
        tab: "Fees",
        icon: "M7.5 4.5h9M7.5 8.25h9M7.5 12h2.25a3.75 3.75 0 0 0 0-7.5M7.5 12l6.75 7.5",
      },
      { label: "Expenses", href: "/expenses" },
      { label: "Reports", href: "/reports" },
    ],
  },
  {
    title: "Talking to residents",
    items: [
      {
        label: "Complaints",
        href: "/complaints",
        tab: "Complaints",
        icon: "M4.5 4.5h15v11.25H12L7.5 19.5v-3.75h-3ZM12 7.5v3M12 12.75v.01",
      },
      {
        label: "Inbox",
        href: "/inbox",
        tab: "Messages",
        also: ["/messages"],
        icon: "M3.75 6h16.5v12H3.75ZM3.75 6.75 12 12.75l8.25-6",
      },
      { label: "Message residents", href: "/messages" },
      { label: "Notice board", href: "/notices" },
    ],
  },
  {
    title: "Every day",
    items: [
      { label: "Food", href: "/mess" },
      { label: "Night roll call", href: "/attendance" },
      { label: "Staff attendance", href: "/staff-attendance" },
      { label: "Visitors", href: "/visitors" },
    ],
  },
  { items: [{ label: "Settings", href: "/settings" }] },
];

const isTab = (item: NavItem | TabItem): item is TabItem => "tab" in item;

export const TAB_ITEMS = NAV_GROUPS.flatMap((group) => group.items).filter(isTab);

/** Everything the tabs leave out, still in its groups. */
export const MORE_GROUPS: readonly NavGroup[] = NAV_GROUPS.map((group) => ({
  ...group,
  items: group.items.filter((item) => !isTab(item)),
})).filter((group) => group.items.length > 0);
