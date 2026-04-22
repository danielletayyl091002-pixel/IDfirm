import { NextResponse } from "next/server";
import { checkRate } from "@/lib/rate-limit";
import { getQuoteByToken } from "@/lib/db/queries/portal";
import { withFirm } from "@/lib/db/client";
import { contracts, firmContractTemplates, firms as firmsT, projects as projectsT, clients as clientsT, leads as leadsT, quotes as quotesT } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { renderContractMarkdown } from "@/lib/contract/render";
import { renderContractBuffer } from "@/lib/pdf/contract";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Rate limit: 30 contract PDF fetches per hour per token. Cheap to generate
  // but we don't want a broken client fetching it in a tight loop.
  const rate = checkRate(`portal:contract:${token}`, 30, 60 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json({ error: "rate_limited" }, {
      status: 429,
      headers: { "retry-after": String(Math.ceil(rate.retryAfterMs / 1000)) },
    });
  }
  const view = await getQuoteByToken(token);
  if (!view.ok) {
    const code = view.code === "expired" ? 410 : view.code === "not_viewable" ? 409 : 404;
    return NextResponse.json({ error: view.code }, { status: code });
  }
  if (view.quote.status !== "accepted") return NextResponse.json({ error: "quote_not_accepted" }, { status: 409 });

  const firmId = view.firm.id;
  const result = await withFirm(firmId, async (tx) => {
    const [firmRow] = await tx.select().from(firmsT).where(eq(firmsT.id, firmId));
    const [contract] = await tx.select().from(contracts).where(and(eq(contracts.quoteId, view.quote.id))).orderBy(contracts.createdAt);
    const [projectRow] = await tx.select().from(projectsT).where(eq(projectsT.id, view.project.id));
    const [clientRow] = projectRow ? await tx.select().from(clientsT).where(eq(clientsT.id, projectRow.clientId)) : [undefined];
    const [quoteRow] = await tx.select().from(quotesT).where(eq(quotesT.id, view.quote.id));
    const [leadRow] = projectRow?.leadId ? await tx.select().from(leadsT).where(eq(leadsT.id, projectRow.leadId)) : [undefined];
    const [templateRow] = await tx.select().from(firmContractTemplates)
      .where(and(eq(firmContractTemplates.firmId, firmId), eq(firmContractTemplates.version, contract?.templateVersion ?? "v1")));
    return { firmRow, contract, projectRow, clientRow, leadRow, quoteRow, templateRow };
  });
  if (!result.firmRow || !result.contract || !result.projectRow || !result.clientRow || !result.templateRow || !result.quoteRow) {
    return NextResponse.json({ error: "linked_row_missing" }, { status: 404 });
  }

  const md = renderContractMarkdown(result.templateRow.contentMd, {
    firm: {
      name: result.firmRow.name, uen: result.firmRow.uen,
      casetrustRegistered: result.firmRow.casetrustRegistered,
      casetrustNumber: result.firmRow.casetrustNumber,
      defaultDepositPctBps: result.firmRow.defaultDepositPctBps,
    },
    client: { name: result.clientRow.name, address: result.clientRow.address },
    project: { name: result.projectRow.name, address: result.projectRow.propertyAddress },
    quote: {
      totalCents: result.quoteRow.totalCents,
      scopeSummary: result.leadRow?.scopeSummary ?? null,
      timeline: result.leadRow?.timeline ?? null,
    },
    signedLocation: "Singapore",
    signedDate: result.contract.signedAt ?? new Date(),
    signedByName: result.contract.signedByName,
  });

  const buf = await renderContractBuffer({ title: `Interior Design Services Agreement — ${result.projectRow.name}`, renderedMarkdown: md });
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="contract-${result.contract.id.slice(0, 8)}.pdf"`,
    },
  });
}
