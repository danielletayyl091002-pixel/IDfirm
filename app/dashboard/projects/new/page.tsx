import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { listClientsBasic, listFirmUsersBasic, listAcceptedQuotesWithoutProject } from "@/lib/db/queries/projects";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { NewProjectForm } from "./form";

export default async function NewProjectPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const [clients, users, quotes] = await Promise.all([
    listClientsBasic(s.firmId),
    listFirmUsersBasic(s.firmId),
    listAcceptedQuotesWithoutProject(s.firmId),
  ]);
  return (
    <div>
      <PageHeader
        title="New project"
        subtitle="Create from an accepted quote (inherits client + name) or start blank."
      />
      <ContentCard>
        <ContentCardBody>
          <NewProjectForm clients={clients} users={users} quotes={quotes} />
        </ContentCardBody>
      </ContentCard>
    </div>
  );
}
