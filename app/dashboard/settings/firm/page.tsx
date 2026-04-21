import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { db } from "@/lib/db/client";
import { firms } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { FirmProfileForm } from "./form";

export default async function FirmProfilePage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const [firm] = await db.select().from(firms).where(eq(firms.id, s.firmId));
  if (!firm) redirect("/login");
  return (
    <FirmProfileForm
      initial={{
        name: firm.name,
        uen: firm.uen ?? "",
        gstRegistered: firm.gstRegistered,
        casetrustRegistered: firm.casetrustRegistered,
        casetrustNumber: firm.casetrustNumber ?? "",
        invoiceNumberPrefix: firm.invoiceNumberPrefix,
        defaultDepositPctBps: firm.defaultDepositPctBps,
      }}
    />
  );
}
