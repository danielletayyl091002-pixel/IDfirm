import { redirect } from "next/navigation";

/**
 * Thin redirect to the My requests tab of the shared approvals surface.
 * Declared as its own route because the sidebar (and permission gates for
 * designer-role users who don't see the main Approvals queue) links here
 * directly.
 */
export default function MyRequestsRedirect() {
  redirect("/dashboard/approvals?tab=my-requests");
}
