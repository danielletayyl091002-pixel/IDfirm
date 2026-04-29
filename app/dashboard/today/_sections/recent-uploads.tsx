import Link from "next/link";
import { FileText } from "lucide-react";
import { ContentCard, ContentCardBody, ContentCardHeader } from "@/components/layout/content-card";
import type { TodayView } from "@/lib/db/queries/today-view";

export function RecentUploadsSection({ data }: { data: TodayView["recentUploads"] }) {
  if (data.count === 0) return null;
  return (
    <section id="recent-uploads" className="scroll-mt-20">
      <ContentCard>
        <ContentCardHeader title="Recent uploads" subtitle={`${data.count} in the last 24h`} />
        <ContentCardBody>
          <ul className="flex flex-wrap gap-3">
            {data.items.map((d) => {
              const thumbUrl = d.thumbnailUrl
                ? `/api/documents/download?path=${encodeURIComponent(d.thumbnailUrl)}`
                : null;
              return (
                <li key={d.id}>
                  <Link
                    href={`/dashboard/documents/${d.id}` as never}
                    className="flex w-32 flex-col gap-1 rounded-md border bg-background p-2 hover:shadow-sm"
                  >
                    <div className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded bg-muted/50">
                      {thumbUrl ? (
                        <img src={thumbUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <FileText className="h-8 w-8 text-muted-foreground" />
                      )}
                    </div>
                    <span className="truncate text-xs font-medium" title={d.displayName}>
                      {d.displayName}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </ContentCardBody>
      </ContentCard>
    </section>
  );
}
