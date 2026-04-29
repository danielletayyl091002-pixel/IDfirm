import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { File as FileIcon } from "lucide-react";

export function PreviewTab({
  storagePath, mimeType,
}: {
  storagePath: string;
  mimeType: string | null;
}) {
  const url = `/api/documents/download?path=${encodeURIComponent(storagePath)}`;
  const isImage = (mimeType ?? "").startsWith("image/");
  const isPdf = (mimeType ?? "").includes("pdf");

  return (
    <ContentCard>
      <ContentCardBody>
        {isImage && (
          <img src={url} alt="Document preview" className="max-h-[600px] w-full rounded border object-contain" />
        )}
        {isPdf && (
          <iframe
            src={url}
            sandbox=""
            className="h-[600px] w-full rounded border"
            title="PDF preview"
          />
        )}
        {!isImage && !isPdf && (
          <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-muted-foreground">
            <FileIcon className="h-10 w-10" />
            <p>Preview not available for this file type.</p>
            <a href={url} className="text-primary underline" download>
              Download
            </a>
          </div>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
