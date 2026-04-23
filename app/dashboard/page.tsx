import { redirect, RedirectType } from "next/navigation";

/**
 * /dashboard → /dashboard/today. 307 temporary redirect so sidebar's
 * "Today" item is the canonical landing URL; /dashboard/overview is the
 * legacy cards dashboard, still reachable via the sidebar.
 */
export default function DashboardRoot() {
  redirect("/dashboard/today", RedirectType.replace);
}
