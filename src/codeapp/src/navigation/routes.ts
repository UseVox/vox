import type { FluentIcon } from "@fluentui/react-icons";
import {
  Home24Regular, CalendarToday24Regular, DocumentBulletList24Regular, Target24Regular, ClipboardTaskListLtr24Regular,
  Pulse24Regular,
  DataSunburst24Regular,
  People24Regular,
  ArrowRepeatAll24Regular,
  Emoji24Regular,
  DataTrending24Regular,
  Chat24Regular,
  Sparkle24Regular,
  Glasses24Regular,
  Settings24Regular,
} from "@fluentui/react-icons";

export interface NavItem {
  path: string;
  label: string;
  icon: FluentIcon;
  /** Only shown to users with the Vox Admin role. */
  admin?: boolean;
  soon?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { path: "/", label: "Today", icon: CalendarToday24Regular },
  { path: "/overview", label: "Overview", icon: Home24Regular },
  { path: "/brief", label: "Leadership brief", icon: DocumentBulletList24Regular },
  { path: "/priorities", label: "Priorities", icon: Target24Regular },
  { path: "/actions", label: "Follow-ups", icon: ClipboardTaskListLtr24Regular },
  { path: "/live", label: "Live operations", icon: Pulse24Regular },
  { path: "/topics", label: "Topics", icon: DataSunburst24Regular },
  { path: "/customers", label: "Customers", icon: People24Regular },
  { path: "/repeat", label: "Repeat & effort", icon: ArrowRepeatAll24Regular },
  { path: "/friction", label: "Quiet friction", icon: Emoji24Regular },
  { path: "/trends", label: "Trends", icon: DataTrending24Regular },
  { path: "/lenses", label: "Product · Sales · Marketing", icon: Glasses24Regular },
  { path: "/conversations", label: "Conversations", icon: Chat24Regular },
  { path: "/ask", label: "Ask Vox", icon: Sparkle24Regular },
  { path: "/admin", label: "Admin", icon: Settings24Regular, admin: true },
];
