import { PageHeader } from "@/components/layout/page-header";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";

export default function IntegrationsPage() {
  return (
    <div>
      <PageHeader
        title="Integrations"
        subtitle="External services. OAuth connections land in Phase 3."
      />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <ContentCard>
          <ContentCardHeader title="Xero accounting" subtitle="Two-way sync of invoices + bills" />
          <ContentCardBody>
            <p className="text-sm text-muted-foreground">OAuth connect — <b>coming soon (Phase 3)</b>. Stub UI for now.</p>
            <button disabled className="mt-4 rounded-md border px-3 py-2 text-xs opacity-50">Connect Xero</button>
          </ContentCardBody>
        </ContentCard>
        <ContentCard>
          <ContentCardHeader title="WhatsApp Business" subtitle="Inbound client comms + outbound templates" />
          <ContentCardBody>
            <p className="text-sm text-muted-foreground">Requires Meta Business verification. Phase 3.</p>
          </ContentCardBody>
        </ContentCard>
      </div>
    </div>
  );
}
