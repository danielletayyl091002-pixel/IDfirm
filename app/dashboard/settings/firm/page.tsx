import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { db } from "@/lib/db/client";
import { firms } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { FirmProfileForm } from "./form";

export default async function FirmProfilePage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const [firm] = await db.select().from(firms).where(eq(firms.id, s.firmId));
  if (!firm) redirect("/login");
  return (
    <div>
      <PageHeader
        title="Firm settings"
        subtitle="Legal and compliance profile used in contracts and invoices."
      />
      <ContentCard>
        <ContentCardBody>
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
        </ContentCardBody>
      </ContentCard>
    </div>
  );
}
