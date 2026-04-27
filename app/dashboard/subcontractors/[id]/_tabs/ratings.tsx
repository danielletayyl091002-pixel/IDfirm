import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { Star } from "lucide-react";
import type { RatingRow } from "@/lib/db/queries/subcontractor-ratings";

export function RatingsTab({ ratings }: { ratings: RatingRow[] }) {
  if (ratings.length === 0) {
    return <ContentCard><ContentCardBody><p className="py-6 text-center text-sm text-muted-foreground">No ratings yet.</p></ContentCardBody></ContentCard>;
  }
  return (
    <ContentCard>
      <ContentCardBody>
        <ul className="space-y-3">
          {ratings.map((r) => (
            <li key={r.id} className="rounded-md border bg-background p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-1">
                  {Array.from({ length: 5 }, (_, i) => (
                    <Star
                      key={i}
                      className={`h-3.5 w-3.5 ${i < r.rating ? "fill-amber-500 text-amber-500" : "text-muted-foreground"}`}
                    />
                  ))}
                  {r.onTime !== null && (
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] ${r.onTime ? "bg-success/15 text-success" : "bg-amber-500/15 text-amber-700"}`}>
                      {r.onTime ? "on time" : "late"}
                    </span>
                  )}
                  {r.disputeFlagged && <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-[10px] text-destructive">disputed</span>}
                </div>
                <span className="text-xs text-muted-foreground tabular-nums">{new Date(r.createdAt).toLocaleDateString()}</span>
              </div>
              {r.comments && <p className="mt-2 text-sm text-muted-foreground">{r.comments}</p>}
            </li>
          ))}
        </ul>
      </ContentCardBody>
    </ContentCard>
  );
}
