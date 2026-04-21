"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { DOC_TYPES, ALLOWED_ASSOCIATIONS, type DocType } from "@/lib/validation/document";
import { uploadDocumentAction } from "../actions";

export function UploadForm() {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [file, setFile] = React.useState<File | null>(null);
  const [docType, setDocType] = React.useState<DocType>("other");
  const [notes, setNotes] = React.useState("");
  const [assocKind, setAssocKind] = React.useState<"none" | "project" | "vendor" | "client" | "quote" | "supplier_invoice">("none");
  const [assocId, setAssocId] = React.useState("");

  const allowedAssoc = ALLOWED_ASSOCIATIONS[docType];

  React.useEffect(() => {
    if (!allowedAssoc.includes(assocKind)) setAssocKind("none");
  }, [docType, allowedAssoc, assocKind]);

  function submit() {
    if (!file) { toast.error("Pick a file"); return; }
    if (assocKind !== "none" && !assocId.trim()) { toast.error("Enter the association id"); return; }
    start(async () => {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("input", JSON.stringify({
        docType, sourceChannel: "upload", notes,
        association: assocKind === "none" ? { kind: "none" } : { kind: assocKind, id: assocId.trim() },
      }));
      const res = await uploadDocumentAction(fd);
      if (res.ok) { toast.success("Uploaded"); router.push(`/dashboard/documents/${res.id}`); }
      else toast.error("Upload failed", { description: res.error });
    });
  }

  return (
    <div className="space-y-4 rounded-lg border bg-card p-5">
      <div>
        <Label>File</Label>
        <Input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
               onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        {file && <p className="mt-1 text-xs text-muted-foreground">{file.name} · {(file.size / 1024).toFixed(1)} KB</p>}
      </div>
      <div>
        <Label>Doc type</Label>
        <Select value={docType} onValueChange={(v) => setDocType(v as DocType)}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {DOC_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label>Associate with</Label>
        <Select value={assocKind} onValueChange={(v) => setAssocKind(v as typeof assocKind)}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {allowedAssoc.map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}
          </SelectContent>
        </Select>
        {assocKind !== "none" && (
          <div className="mt-2">
            <Label>{assocKind} id (UUID)</Label>
            <Input value={assocId} onChange={(e) => setAssocId(e.target.value)} />
          </div>
        )}
      </div>
      <div>
        <Label>Notes</Label>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3}
                  className="mt-1 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm" />
      </div>
      <Button onClick={submit} disabled={pending || !file}>{pending ? "Uploading…" : "Upload"}</Button>
    </div>
  );
}
