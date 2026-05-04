"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Plus, UserCircle2, Calendar, Flag, MoreHorizontal, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import type { TaskRow } from "@/lib/db/queries/tasks";
import {
  createTaskAction, completeTaskAction, reassignTaskAction, cancelTaskAction,
} from "@/app/dashboard/_polymorphic/tasks-actions";

type UserOption = { id: string; name: string };

export function TasksPanel({
  entityType,
  entityId,
  initialTasks,
  users,
  className,
}: {
  entityType: string;
  entityId: string;
  initialTasks: TaskRow[];
  users: UserOption[];
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);

  const openTasks = initialTasks.filter((t) => t.status === "pending" || t.status === "in_progress");
  const doneTasks = initialTasks.filter((t) => t.status === "completed");
  const [showDone, setShowDone] = React.useState(false);

  return (
    <div className={className}>
      <div className="flex justify-end">
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          <Plus className="mr-1 h-3.5 w-3.5" />Add task
        </Button>
      </div>

      {open && (
        <AddTaskRow
          users={users}
          entityType={entityType}
          entityId={entityId}
          onClose={(created) => { setOpen(false); if (created) router.refresh(); }}
        />
      )}

      {openTasks.length === 0 && doneTasks.length === 0 && !open && (
        <p className="mt-4 text-sm text-muted-foreground">No tasks yet.</p>
      )}

      {openTasks.length > 0 && (
        <div className="mt-3 space-y-2">
          {openTasks.map((t) => <TaskItem key={t.id} task={t} users={users} />)}
        </div>
      )}

      {doneTasks.length > 0 && (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setShowDone((s) => !s)}
            className="text-xs text-muted-foreground hover:text-foreground hover:underline"
          >
            {showDone ? "Hide" : "Show"} completed ({doneTasks.length})
          </button>
          {showDone && (
            <div className="mt-2 space-y-2 opacity-75">
              {doneTasks.map((t) => <TaskItem key={t.id} task={t} users={users} />)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function AddTaskRow({ users, entityType, entityId, onClose }: {
  users: UserOption[]; entityType: string; entityId: string; onClose: (created: boolean) => void;
}) {
  const [title, setTitle] = React.useState("");
  const [assignee, setAssignee] = React.useState<string>("");
  const [dueDate, setDueDate] = React.useState("");
  const [priority, setPriority] = React.useState<"low" | "medium" | "high" | "urgent">("medium");
  const [pending, setPending] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || pending) return;
    setPending(true);
    try {
      const res = await createTaskAction({
        entityType, entityId, title: title.trim(),
        assigneeUserId: assignee || null,
        dueDate: dueDate || null,
        priority,
      });
      if (res.ok) { toast.success("Task added"); onClose(true); }
      else toast.error("Couldn't add task", { description: (res as { error: string }).error });
    } finally { setPending(false); }
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-2 rounded-lg border bg-card p-3">
      <Input placeholder="What needs to get done?" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus required />
      <div className="grid gap-2 md:grid-cols-3">
        <Select value={assignee || "unassigned"} onValueChange={(v) => setAssignee(v === "unassigned" ? "" : v)}>
          <SelectTrigger><SelectValue placeholder="Assignee" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="unassigned">Unassigned</SelectItem>
            {users.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} placeholder="Due date" />
        <Select value={priority} onValueChange={(v) => setPriority(v as typeof priority)}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {(["low", "medium", "high", "urgent"] as const).map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => onClose(false)} disabled={pending}>Cancel</Button>
        <Button type="submit" size="sm" disabled={pending || !title.trim()}>
          {pending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />}
          Add
        </Button>
      </div>
    </form>
  );
}

export function TaskItem({ task, users, showEntity = false }: { task: TaskRow; users: UserOption[]; showEntity?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const overdue = task.dueDate && task.status !== "completed" && task.status !== "cancelled" &&
    new Date(task.dueDate).getTime() < new Date(new Date().toISOString().slice(0, 10)).getTime();

  async function toggle() {
    setPending(true);
    try {
      if (task.status === "completed") {
        // Simple re-open: cancel wouldn't be right. Call cancel to move off completed, then leave user to re-create.
        toast.info("Completed tasks can't be re-opened — create a new task instead");
      } else {
        const res = await completeTaskAction(task.id);
        if (res.ok) { toast.success("Task completed"); router.refresh(); }
        else toast.error("Couldn't complete");
      }
    } finally { setPending(false); }
  }

  async function reassign(newId: string | null) {
    const res = await reassignTaskAction(task.id, newId);
    if (res.ok) { toast.success("Reassigned"); router.refresh(); }
    else toast.error("Couldn't reassign");
  }
  async function cancel() {
    const res = await cancelTaskAction(task.id);
    if (res.ok) { toast.success("Task cancelled"); router.refresh(); }
    else toast.error("Couldn't cancel");
  }

  const priorityColor = ({
    low: "text-muted-foreground", medium: "text-muted-foreground",
    high: "text-warning", urgent: "text-destructive",
  } as const)[task.priority];

  // Render as a div, not a list item — callers compose this card. The
  // /dashboard/my-tasks page wraps each TaskItem in its own list-item
  // for the bulk-select checkbox column; nesting list items raised a
  // React hydration error.
  return (
    <div className="flex items-start gap-3 rounded-lg border bg-background p-3">
      <Checkbox
        checked={task.status === "completed"}
        disabled={pending}
        onCheckedChange={toggle}
        aria-label={task.status === "completed" ? "Completed" : "Mark complete"}
        className="mt-0.5"
      />
      <div className="min-w-0 flex-1">
        <div className={cn("text-sm", task.status === "completed" && "line-through text-muted-foreground")}>
          {task.title}
        </div>
        {task.description && (
          <div className="mt-0.5 text-xs text-muted-foreground">{task.description}</div>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          {task.assigneeName && <span className="inline-flex items-center gap-1"><UserCircle2 className="h-3 w-3" />{task.assigneeName}</span>}
          {task.dueDate && (
            <span className={cn("inline-flex items-center gap-1 tabular-nums", overdue && "text-destructive font-medium")}>
              <Calendar className="h-3 w-3" />{task.dueDate}{overdue ? " · overdue" : ""}
            </span>
          )}
          <span className={cn("inline-flex items-center gap-1", priorityColor)}>
            <Flag className="h-3 w-3" />{task.priority}
          </span>
          {showEntity && task.entityType && task.entityId && (
            <Link href={`/dashboard/${task.entityType.replace("_", "-")}s/${task.entityId}` as never}
                  className="inline-flex items-center gap-1 hover:text-foreground hover:underline">
              <ExternalLink className="h-3 w-3" />{task.entityType}
            </Link>
          )}
        </div>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon" variant="ghost" aria-label="Task menu"><MoreHorizontal className="h-3.5 w-3.5" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {task.status !== "completed" && task.status !== "cancelled" && (
            <DropdownMenuItem onSelect={cancel}>Cancel task</DropdownMenuItem>
          )}
          <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-muted-foreground">Reassign to</div>
          <DropdownMenuItem onSelect={() => reassign(null)}>Unassigned</DropdownMenuItem>
          {users.map((u) => (
            <DropdownMenuItem key={u.id} onSelect={() => reassign(u.id)}>{u.name}</DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
