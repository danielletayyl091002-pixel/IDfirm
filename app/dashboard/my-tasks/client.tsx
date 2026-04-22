"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { BulkActionsBar } from "@/components/ui/bulk-actions-bar";
import { ContentCard } from "@/components/layout/content-card";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import type { TaskRow, MyTasksFilter } from "@/lib/db/queries/tasks";
import { TaskItem } from "@/components/tasks/tasks-panel";
import { createTaskAction, bulkUpdateTaskStatusAction } from "@/app/dashboard/_polymorphic/tasks-actions";

const FILTERS: { key: MyTasksFilter; label: string }[] = [
  { key: "overdue", label: "Overdue" },
  { key: "today", label: "Today" },
  { key: "this_week", label: "This week" },
  { key: "later", label: "Later" },
  { key: "no_due_date", label: "No due date" },
  { key: "completed", label: "Completed" },
];

type UserOption = { id: string; name: string };

export function MyTasksClient({
  initialTasks, initialFilter, overdueCount, todayCount, users,
}: {
  initialTasks: TaskRow[];
  initialFilter: MyTasksFilter;
  overdueCount: number;
  todayCount: number;
  users: UserOption[];
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const pathname = usePathname();
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  React.useEffect(() => setSelected(new Set()), [initialTasks]);
  const [creating, setCreating] = React.useState(false);

  function toggleRow(id: string) {
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  async function bulkComplete() {
    const res = await bulkUpdateTaskStatusAction(Array.from(selected), "completed");
    if (!res.ok) toast.error("Bulk complete failed", { description: res.details ?? res.error });
    else { toast.success(`Completed ${res.affected}`); setSelected(new Set()); router.refresh(); }
  }
  async function bulkCancel() {
    const res = await bulkUpdateTaskStatusAction(Array.from(selected), "cancelled");
    if (!res.ok) toast.error("Bulk cancel failed", { description: res.details ?? res.error });
    else { toast.success(`Cancelled ${res.affected}`); setSelected(new Set()); router.refresh(); }
  }

  return (
    <div>
      {/* Filter tabs */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1">
          {FILTERS.map((f) => {
            const params = new URLSearchParams(sp);
            params.set("filter", f.key);
            const active = initialFilter === f.key;
            const badge =
              f.key === "overdue" && overdueCount > 0 ? overdueCount :
              f.key === "today" && todayCount > 0 ? todayCount : null;
            return (
              <Link
                key={f.key}
                href={`${pathname}?${params.toString()}` as never}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition-colors",
                  active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {f.label}
                {badge !== null && (
                  <span className={cn(
                    "rounded-full px-1.5 text-[10px] font-semibold tabular-nums",
                    active ? "bg-primary-foreground/20 text-primary-foreground" :
                    f.key === "overdue" ? "bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground",
                  )}>{badge}</span>
                )}
              </Link>
            );
          })}
        </div>
        <Button size="sm" className="ml-auto" onClick={() => setCreating(true)}>
          <Plus className="mr-1 h-3.5 w-3.5" />New task
        </Button>
      </div>

      {initialTasks.length > 0 && (
        <ContentCard padded>
          <ul className="space-y-2">
            {initialTasks.map((t) => (
              <li key={t.id} className="flex items-start gap-2">
                <Checkbox
                  checked={selected.has(t.id)}
                  onCheckedChange={() => toggleRow(t.id)}
                  aria-label={`Select ${t.title}`}
                  className="mt-4"
                />
                <div className="flex-1">
                  <TaskItem task={t} users={users} showEntity />
                </div>
              </li>
            ))}
          </ul>
        </ContentCard>
      )}

      <BulkActionsBar
        selectedCount={selected.size}
        entityLabelSingular="task"
        entityLabelPlural="tasks"
        onClear={() => setSelected(new Set())}
        additionalActions={
          <>
            <Button size="sm" variant="outline" onClick={bulkComplete}>Mark complete</Button>
            <Button size="sm" variant="outline" onClick={bulkCancel}>Cancel tasks</Button>
          </>
        }
      />

      {creating && <NewTaskDialog users={users} onClose={(created) => { setCreating(false); if (created) router.refresh(); }} />}
    </div>
  );
}

function NewTaskDialog({ users, onClose }: { users: UserOption[]; onClose: (created: boolean) => void }) {
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [assignee, setAssignee] = React.useState<string>("");
  const [dueDate, setDueDate] = React.useState("");
  const [priority, setPriority] = React.useState<"low" | "medium" | "high" | "urgent">("medium");
  const [pending, setPending] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setPending(true);
    try {
      // Standalone task — no entity_type/entity_id.
      const res = await createTaskAction({
        title: title.trim(), description: description.trim() || null,
        assigneeUserId: assignee || null, dueDate: dueDate || null, priority,
      });
      if (res.ok) { toast.success("Task created"); onClose(true); }
      else toast.error("Couldn't create", { description: (res as { error: string }).error });
    } finally { setPending(false); }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !pending) onClose(false); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New task</DialogTitle>
          <DialogDescription>Standalone task — not attached to a specific project / lead / etc.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div><Label>Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus required /></div>
          <div>
            <Label>Description (optional)</Label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2}
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <Label>Assignee</Label>
              <Select value={assignee || "unassigned"} onValueChange={(v) => setAssignee(v === "unassigned" ? "" : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  {users.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Due date</Label>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
            <div>
              <Label>Priority</Label>
              <Select value={priority} onValueChange={(v) => setPriority(v as typeof priority)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(["low", "medium", "high", "urgent"] as const).map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onClose(false)} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending || !title.trim()}>
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Create
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
