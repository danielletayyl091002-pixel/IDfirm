"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/components/ui/sonner";
import { addComplianceAction, revokeComplianceAction } from "../../actions";

type Doc = {
  id: string;
  docType: string;
  reference: string | null;
  issuer: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  status: string;
};

export function ComplianceTab({ subId, docs, canEdit }: { subId: string; docs: Doc[]; canEdit: boolean }) {
  const router = useRouter();
  const [adding, setAdding] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [docType, setDocType] = React.useState("");
  const [reference, setReference] = React.useState("");
  const [issuer, setIssuer] = React.useState("");
  const [expiresOn, setExpiresOn] = React.useState("");

  async function add() {
    if (!docType.trim()) return;
    setPending(true);
    try {
      const r = await addComplianceAction({
        subcontractorId: subId, docType, reference: reference || null,
        issuer: issuer || null, expiresOn: expiresOn || null,
      });
      if (r.ok) {
        toast.success("Compliance doc added");
        setAdding(false); setDocType(""); setReference(""); setIssuer(""); setExpiresOn("");
        router.refresh();
      } else toast.error("Failed");
    } finally { setPending(false); }
  }

  async function revoke(id: string) {
    if (!window.confirm("Revoke this compliance document?")) return;
    setPending(true);
    try {
      const r = await revokeComplianceAction(id, subId);
      if (r.ok) { toast.success("Revoked"); router.refresh(); }
      else toast.error("Failed");
    } finally { setPending(false); }
  }

  return (
    <ContentCard>
      <ContentCardBody>
        <div className="mb-3 flex items-center justify-between">
          <div className="text-sm text-muted-foreground">{docs.length} document{docs.length === 1 ? "" : "s"}</div>
          {canEdit && !adding && (
            <Button size="sm" onClick={() => setAdding(true)}><Plus className="mr-1 h-3 w-3" /> Add document</Button>
          )}
        </div>
        {adding && (
          <div className="mb-4 rounded-md border bg-muted/30 p-3">
            <div className="grid gap-2 md:grid-cols-2">
              <div><Label>Doc type</Label><Input value={docType} onChange={(e) => setDocType(e.target.value)} placeholder="e.g. WSH Cert" /></div>
              <div><Label>Reference</Label><Input value={reference} onChange={(e) => setReference(e.target.value)} /></div>
              <div><Label>Issuer</Label><Input value={issuer} onChange={(e) => setIssuer(e.target.value)} /></div>
              <div><Label>Expires on</Label><Input type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} /></div>
            </div>
            <div className="mt-2 flex gap-2">
              <Button size="sm" onClick={add} disabled={pending || !docType.trim()}>
                {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />} Save
              </Button>
              <Button size="sm" variant="outline" onClick={() => setAdding(false)}>Cancel</Button>
            </div>
          </div>
        )}
        {docs.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No compliance docs.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Type</TableHead><TableHead>Reference</TableHead>
                <TableHead>Issuer</TableHead><TableHead>Expires</TableHead>
                <TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {docs.map((d) => (
                <TableRow key={d.id}>
                  <TableCell>{d.docType}</TableCell>
                  <TableCell className="text-xs">{d.reference ?? "—"}</TableCell>
                  <TableCell className="text-xs">{d.issuer ?? "—"}</TableCell>
                  <TableCell className="text-xs">{d.expiresOn ?? "—"}</TableCell>
                  <TableCell>
                    <span className={`rounded-full px-2 py-0.5 text-xs ${
                      d.status === "valid" ? "bg-success/15 text-success" :
                      d.status === "expiring" ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" :
                      d.status === "expired" || d.status === "revoked" ? "bg-destructive/15 text-destructive" :
                      "bg-muted text-muted-foreground"
                    }`}>{d.status}</span>
                  </TableCell>
                  <TableCell className="text-right">
                    {canEdit && d.status !== "revoked" && (
                      <Button size="sm" variant="ghost" onClick={() => revoke(d.id)} disabled={pending}>Revoke</Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
