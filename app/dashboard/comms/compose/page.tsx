import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { withFirm } from "@/lib/db/client";
import { clients } from "@/lib/db/schema";
import { ComposeForm } from "./form";

export default async function ComposePage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const list = await withFirm(s.firmId, (tx) => tx.select({ id: clients.id, name: clients.name }).from(clients));
  return <ComposeForm clients={list} />;
}
