import { redirect } from "next/navigation";
import { getDevSession } from "@/lib/auth/dev-login";
import { UploadForm } from "./upload-form";

export default async function UploadPage() {
  const s = await getDevSession();
  if (!s) redirect("/login");
  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">Upload document</h1>
      <p className="text-sm text-muted-foreground">Max 10 MB. Files land in firm-scoped storage; classifier is Phase 3.</p>
      <UploadForm />
    </div>
  );
}
