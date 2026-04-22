import { redirect } from "next/navigation";
import { Tags } from "lucide-react";
import { getDevSession } from "@/lib/auth/dev-login";
import { listFirmTagsWithCounts } from "@/lib/db/queries/tags";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";
import { EmptyState } from "@/components/ui/empty-state";
import { TagsManagerClient } from "./client";

export default async function TagsSettingsPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const tags = await listFirmTagsWithCounts(s.firmId);
  return (
    <div>
      <PageHeader
        title="Tags"
        subtitle="Firm-wide tag vocabulary. Applied to any entity — leads, projects, quotes, vendors, documents, etc."
      />
      {tags.length === 0 ? (
        <ContentCard>
          <EmptyState
            icon={Tags}
            title="No tags yet"
            description="Create tags to group entities — common examples: VIP, HDB, Condo, Needs follow-up, Landed-landed."
          />
        </ContentCard>
      ) : null}
      <TagsManagerClient initialTags={tags} />
    </div>
  );
}
