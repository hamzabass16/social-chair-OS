import {
  Beaker,
  CalendarClock,
  CalendarDays,
  BookOpen,
  Boxes,
  ChartLine,
  DoorOpen,
  Ellipsis,
  Gauge,
  Package,
  ScrollText,
  Settings,
  Sun,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { Route } from "next";

const DASHBOARD = "/?dashboard=1" as Route;

export type NavItem = {
  href: Route;
  label: string;
  icon: LucideIcon;
};

/**
 * The five tabs that matter on event night. iOS caps a tab bar at five, and
 * these are the ones used on a phone in the house.
 */
export const MOBILE_TABS: NavItem[] = [
  // `?dashboard=1`: in summer, `/` alone lands an admin on Summertime Planning.
  { href: DASHBOARD, label: "Dashboard", icon: Gauge },
  { href: "/events", label: "Events", icon: CalendarDays },
  { href: "/timeline", label: "Timeline", icon: CalendarClock },
  { href: "/roster", label: "Roster", icon: Users },
  { href: "/more", label: "More", icon: Ellipsis },
];

/** The full surface, for the desktop sidebar. */
export const DESKTOP_NAV: NavItem[] = [
  { href: DASHBOARD, label: "Dashboard", icon: Gauge },
  { href: "/events", label: "Events", icon: CalendarDays },
  { href: "/timeline", label: "Timeline", icon: CalendarClock },
  { href: "/roster", label: "Roster", icon: Users },
  { href: "/guests", label: "Guests", icon: ScrollText },
  { href: "/beverage", label: "Beverage", icon: Beaker },
  { href: "/stock", label: "Stock", icon: Boxes },
  { href: "/equipment", label: "Equipment", icon: Package },
  { href: "/doors", label: "Pre-doors", icon: DoorOpen },
  { href: "/analytics", label: "Analytics", icon: ChartLine },
  { href: "/summer", label: "Summer", icon: Sun },
  { href: "/reference", label: "Reference", icon: BookOpen },
  { href: "/more", label: "Settings", icon: Settings },
];

export function isCurrent(pathname: string, href: string) {
  const path = href.split("?")[0];
  return path === "/" ? pathname === "/" : pathname.startsWith(path);
}
