import { AlertOctagon } from "lucide-react";
import { ContentCard, ContentCardHeader, ContentCardBody } from "@/components/layout/content-card";

type Counts = Record<string, number>;

const ORDER: Array<{ key: string; label: string; tone: string }> = [
  { key: "critical", label: "Critical", tone: "bg-destructive" },
  { key: "major",    label: "Major",    tone: "bg-amber-500" },
  { key: "minor",    label: "Minor",    tone: "bg-yellow-400" },
  { key: "cosmetic", label: "Cosmetic", tone: "bg-muted-foreground/40" },
];

export function OpenDefectsPanel({ counts }: { counts: Counts }) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...Object.values(counts));
  return (
    <ContentCard>
      <ContentCardHeader
        title={
          <span className="inline-flex items-center gap-2 text-destructive">
            <AlertOctagon className="h-4 w-4" /> Open defects
          </span>
        }
        subtitle={`${total} open across active DLPs`}
      />
      <ContentCardBody>
        {total === 0 ? (
          <p className="text-sm text-muted-foreground">No open defects firm-wide.</p>
        ) : (
          <div className="space-y-2">
            {ORDER.map((row) => {
              const v = counts[row.key] ?? 0;
              return (
                <div key={row.key} className="flex items-center gap-2">
                  <div className="w-20 text-xs uppercase tracking-wider text-muted-foreground">{row.label}</div>
                  <div className="flex-1">
                    <div className="h-3 overflow-hidden rounded-full bg-muted">
                      <div className={`h-full ${row.tone}`} style={{ width: `${Math.round((v / max) * 100)}%` }} />
                    </div>
                  </div>
                  <div className="w-10 text-right text-sm tabular-nums">{v}</div>
                </div>
              );
            })}
          </div>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
