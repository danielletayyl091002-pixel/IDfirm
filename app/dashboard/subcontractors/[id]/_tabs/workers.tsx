"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, RefreshCw } from "lucide-react";
import { ContentCard, ContentCardBody } from "@/components/layout/content-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/components/ui/sonner";
import {
  addWorkerAction, terminateWorkerAction,
  bulkRefreshWorkPermitsAction,
} from "../../actions";
import type { WorkerRow } from "@/lib/db/queries/subcontractor-workers";
import { PermitDialog, permitStatusPillClass } from "../_dialogs/permit-dialog";

const PERMIT_LABELS: Record<string, string> = {
  citizen: "Citizen", pr: "PR", s_pass: "S Pass", work_permit: "WP",
  employment_pass: "EP", not_applicable: "—", other: "Other",
};

function maskPermit(num: string | null): string {
  if (!num) return "—";
  if (num.length <= 4) return `••••${num}`;
  return `••••${num.slice(-4)}`;
}

/**
 * canEdit  → SUBCONTRACTOR_EDIT (add/terminate worker, edit core fields)
 * canEditPermit → WORK_PERMIT_EDIT (edit permit dialog, refresh statuses)
 *
 * Slice multi-role-audit (SS-C1): site_supervisor has WORK_PERMIT_EDIT but
 * not SUBCONTRACTOR_EDIT, so they can update permit data on a worker
 * without being able to add/terminate workers. Workers are
 * subcontractor-scoped (not project-scoped), so the per-project
 * supervisor_if_assigned marker doesn't apply on this page — granted
 * blanket WORK_PERMIT_EDIT to site_supervisor by policy (limited # of
 * supervisors per firm).
 */
export function WorkersTab({
  subId, workers, canEdit, canEditPermit,
}: { subId: string; workers: WorkerRow[]; canEdit: boolean; canEditPermit: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [name, setName] = React.useState("");
  const [role, setRole] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [permitDialogWorker, setPermitDialogWorker] = React.useState<WorkerRow | null>(null);

  async function add() {
    if (!name.trim()) return;
    setPending(true);
    try {
      const r = await addWorkerAction({ subcontractorId: subId, name, role: role || null, phone: phone || null });
      if (r.ok) {
        toast.success("Worker added");
        setName(""); setRole(""); setPhone(""); setOpen(false);
        router.refresh();
      } else toast.error("Failed");
    } finally { setPending(false); }
  }

  async function terminate(workerId: string) {
    if (!window.confirm("Terminate this worker?")) return;
    setPending(true);
    try {
      const r = await terminateWorkerAction(workerId, subId);
      if (r.ok) { toast.success("Terminated"); router.refresh(); }
      else toast.error("Failed");
    } finally { setPending(false); }
  }

  async function refresh() {
    setPending(true);
    try {
      const r = await bulkRefreshWorkPermitsAction();
      if (r && "updated" in r) { toast.success(`Refreshed ${r.updated} workers`); router.refresh(); }
      else toast.error("Failed");
    } finally { setPending(false); }
  }

  return (
    <ContentCard>
      <ContentCardBody>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm text-muted-foreground">{workers.length} worker{workers.length === 1 ? "" : "s"}</div>
          <div className="flex gap-2">
            {canEditPermit && (
              <Button size="sm" variant="outline" onClick={refresh} disabled={pending}>
                <RefreshCw className="mr-1 h-3 w-3" /> Refresh permit statuses
              </Button>
            )}
            {canEdit && !open && (
              <Button size="sm" onClick={() => setOpen(true)}><Plus className="mr-1 h-3 w-3" /> Add worker</Button>
            )}
          </div>
        </div>
        {open && (
          <div className="mb-4 rounded-md border bg-muted/30 p-3">
            <div className="grid gap-2 md:grid-cols-3">
              <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div><Label>Role</Label><Input value={role} onChange={(e) => setRole(e.target.value)} /></div>
              <div><Label>Phone</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
            </div>
            <div className="mt-2 flex gap-2">
              <Button size="sm" onClick={add} disabled={pending || !name.trim()}>
                {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />} Save
              </Button>
              <Button size="sm" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            </div>
          </div>
        )}
        {workers.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No workers yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Permit type</TableHead>
                <TableHead>Permit #</TableHead>
                <TableHead>Expiry</TableHead>
                <TableHead>Permit status</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {workers.map((w) => (
                <TableRow key={w.id}>
                  <TableCell>{w.name}</TableCell>
                  <TableCell className="text-xs">{w.role ?? "—"}</TableCell>
                  <TableCell className="text-xs">{PERMIT_LABELS[w.workPermitType] ?? w.workPermitType}</TableCell>
                  <TableCell className="text-xs font-mono">{maskPermit(w.workPermitNumber)}</TableCell>
                  <TableCell className="text-xs tabular-nums">{w.workPermitExpiryDate ?? "—"}</TableCell>
                  <TableCell>
                    <span className={`rounded-full px-2 py-0.5 text-xs ${permitStatusPillClass(w.workPermitStatus)}`}>
                      {w.workPermitStatus.replace(/_/g, " ")}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className={`rounded-full px-2 py-0.5 text-xs ${
                      w.status === "active" ? "bg-success/15 text-success" :
                      w.status === "terminated" ? "bg-destructive/15 text-destructive" :
                      "bg-muted text-muted-foreground"
                    }`}>{w.status}</span>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      {canEditPermit && (
                        <Button size="sm" variant="ghost" onClick={() => setPermitDialogWorker(w)} disabled={pending}>
                          Edit permit
                        </Button>
                      )}
                      {canEdit && w.status !== "terminated" && (
                        <Button size="sm" variant="ghost" onClick={() => terminate(w.id)} disabled={pending}>Terminate</Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {permitDialogWorker && (
          <PermitDialog
            worker={permitDialogWorker} subId={subId}
            onClose={() => setPermitDialogWorker(null)}
          />
        )}
      </ContentCardBody>
    </ContentCard>
  );
}
