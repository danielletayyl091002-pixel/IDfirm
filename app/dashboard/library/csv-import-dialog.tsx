"use client";

import * as React from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";

type ImportResult = { ok: boolean; imported: number; errors: { row: number; message: string }[] };

export function CsvImportDialog(props: {
  kind: "materials" | "labor";
  importAction: (text: string) => Promise<ImportResult>;
  onClose: () => void;
}) {
  const [text, setText] = React.useState("");
  const [result, setResult] = React.useState<ImportResult | null>(null);
  const [pending, startTransition] = React.useTransition();

  function handleFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => setText(String(reader.result ?? ""));
    reader.readAsText(file);
  }

  async function submit() {
    setResult(null);
    startTransition(async () => {
      const res = await props.importAction(text);
      setResult(res);
      if (res.ok) {
        toast.success(`Imported ${res.imported} row${res.imported === 1 ? "" : "s"}`);
      } else {
        const first = res.errors.slice(0, 3).map((e) => `row ${e.row}: ${e.message}`);
        const extra = res.errors.length > 3 ? ` and ${res.errors.length - 3} more` : "";
        toast.error("CSV import rejected — no rows inserted", {
          description: first.join("\n") + extra,
        });
      }
    });
  }

  const template = props.kind === "materials"
    ? "category,sku,description,unit,unit_cost_sgd,markup_pct,vendor,lead_time_days,hdb_approved,tags\ntiling,TILE-002,Marble tile,sqft,12.50,35,StoneCo,21,true,bathroom|floor"
    : "trade,rate_sgd,unit\ncarpentry,450.00,per_day\npainting,3.50,per_sqft";

  return (
    <Dialog open onOpenChange={(o) => { if (!o) props.onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import {props.kind} CSV</DialogTitle>
          <DialogDescription>
            All-or-nothing: if any row fails validation, nothing is imported and row errors are shown below.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
              }}
            />
          </div>
          <div>
            <label className="text-sm font-medium">…or paste CSV:</label>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={template}
              className="mt-1 h-40 w-full rounded-md border border-input bg-transparent px-3 py-2 font-mono text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">CSV format</summary>
            <pre className="mt-2 rounded bg-muted p-2">{template}</pre>
          </details>

          {result && (
            <div className={`rounded-md border px-3 py-2 text-sm ${result.ok ? "border-green-500/40 bg-green-500/5" : "border-destructive bg-destructive/10 text-destructive"}`}>
              {result.ok ? (
                <p>Imported {result.imported} row{result.imported === 1 ? "" : "s"}.</p>
              ) : (
                <div className="space-y-1">
                  <p className="font-medium">No rows imported. {result.errors.length} error{result.errors.length === 1 ? "" : "s"}:</p>
                  <ul className="max-h-32 overflow-auto font-mono text-xs">
                    {result.errors.map((e, i) => (
                      <li key={i}>row {e.row}: {e.message}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => props.onClose()}>Close</Button>
          <Button type="button" onClick={submit} disabled={pending || !text.trim()}>
            {pending ? "Importing…" : "Import"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
