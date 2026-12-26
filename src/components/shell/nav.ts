export interface NavItem {
  label: string;
  href: string;
}

/** A section with its own tab at the bottom of a phone. */
export interface TabItem extends NavItem {
  /** The tab's name, short enough for a fifth of the screen. */
  tab: string;
  /** An SVG path on a 24px grid. */
  icon: string;
}

/** Primary navigation, in sidebar order. */
export const NAV_ITEMS: readonly (NavItem | TabItem)[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    tab: "Home",
    icon: "M3 11.25 12 3.75l9 7.5M5.25 9.75V20.25h4.5v-6h4.5v6h4.5V9.75",
  },
  { label: "Rooms & beds", href: "/rooms" },
  {
    label: "Residents",
    href: "/residents",
    tab: "Residents",
    icon: "M12 11.25a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5ZM4.5 20.25a7.5 7.5 0 0 1 15 0",
  },
  { label: "Occupancy", href: "/occupancy" },
  {
    label: "Fees",
    href: "/fees",
    tab: "Fees",
    icon: "M7.5 4.5h9M7.5 8.25h9M7.5 12h2.25a3.75 3.75 0 0 0 0-7.5M7.5 12l6.75 7.5",
  },
  { label: "Expenses", href: "/expenses" },
  {
    label: "Complaints",
    href: "/complaints",
    tab: "Complaints",
    icon: "M4.5 4.5h15v11.25H12L7.5 19.5v-3.75h-3ZM12 7.5v3M12 12.75v.01",
  },
  { label: "Questions", href: "/questions" },
  { label: "Notice board", href: "/notices" },
  { label: "Message residents", href: "/messages" },
  { label: "Food", href: "/mess" },
  { label: "Night roll call", href: "/attendance" },
  { label: "Staff attendance", href: "/staff-attendance" },
  { label: "Visitors", href: "/visitors" },
  { label: "Reports", href: "/reports" },
  { label: "Settings", href: "/settings" },
];

const isTab = (item: NavItem | TabItem): item is TabItem => "tab" in item;

export const TAB_ITEMS = NAV_ITEMS.filter(isTab);
/** Everything the tabs leave out. */
export const MORE_ITEMS = NAV_ITEMS.filter((item) => !isTab(item));
