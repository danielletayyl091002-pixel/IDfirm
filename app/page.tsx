import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";

export default async function HomePage() {
  const session = await getDevSession();
  redirect(session ? "/dashboard/library" : "/login");
}
