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
import { addWorkerAction, terminateWorkerAction } from "../../actions";
import type { WorkerRow } from "@/lib/db/queries/subcontractor-workers";

export function WorkersTab({ subId, workers, canEdit }: { subId: string; workers: WorkerRow[]; canEdit: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [name, setName] = React.useState("");
  const [role, setRole] = React.useState("");
  const [phone, setPhone] = React.useState("");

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

  return (
    <ContentCard>
      <ContentCardBody>
        <div className="mb-3 flex items-center justify-between">
          <div className="text-sm text-muted-foreground">{workers.length} worker{workers.length === 1 ? "" : "s"}</div>
          {canEdit && !open && (
            <Button size="sm" onClick={() => setOpen(true)}><Plus className="mr-1 h-3 w-3" /> Add worker</Button>
          )}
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
                <TableHead>Name</TableHead><TableHead>Role</TableHead><TableHead>Phone</TableHead>
                <TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {workers.map((w) => (
                <TableRow key={w.id}>
                  <TableCell>{w.name}</TableCell>
                  <TableCell className="text-xs">{w.role ?? "—"}</TableCell>
                  <TableCell className="text-xs">{w.phone ?? "—"}</TableCell>
                  <TableCell>
                    <span className={`rounded-full px-2 py-0.5 text-xs ${
                      w.status === "active" ? "bg-success/15 text-success" :
                      w.status === "terminated" ? "bg-destructive/15 text-destructive" :
                      "bg-muted text-muted-foreground"
                    }`}>{w.status}</span>
                  </TableCell>
                  <TableCell className="text-right">
                    {canEdit && w.status !== "terminated" && (
                      <Button size="sm" variant="ghost" onClick={() => terminate(w.id)} disabled={pending}>Terminate</Button>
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
