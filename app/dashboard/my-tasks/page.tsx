import { redirect } from "next/navigation";
import { CheckSquare } from "lucide-react";
import { getDevSession } from "@/lib/auth/dev-login";
import {
  listMyTasks, countMyOverdue, countMyToday, type MyTasksFilter,
} from "@/lib/db/queries/tasks";
import { listFirmUsersBasic } from "@/lib/db/queries/projects";
import { PageHeader } from "@/components/layout/page-header";
import { ContentCard } from "@/components/layout/content-card";
import { EmptyState } from "@/components/ui/empty-state";
import { MyTasksClient } from "./client";

const FILTERS: MyTasksFilter[] = ["overdue", "today", "this_week", "later", "no_due_date", "completed"];
function coerceFilter(raw: string | undefined): MyTasksFilter {
  return (raw && (FILTERS as readonly string[]).includes(raw)) ? raw as MyTasksFilter : "today";
}

export default async function MyTasksPage({
  searchParams,
}: { searchParams: Promise<{ filter?: string }> }) {
  const s = await getDevSession();
  if (!s) redirect("/login");
  const sp = await searchParams;
  const filter = coerceFilter(sp.filter);
  const [tasks, overdue, today, users] = await Promise.all([
    listMyTasks(s.firmId, s.userId, filter),
    countMyOverdue(s.firmId, s.userId),
    countMyToday(s.firmId, s.userId),
    listFirmUsersBasic(s.firmId),
  ]);
  return (
    <div>
      <PageHeader
        title="My tasks"
        subtitle={`${overdue} overdue · ${today} due today`}
      />
      <MyTasksClient
        initialTasks={tasks}
        initialFilter={filter}
        overdueCount={overdue}
        todayCount={today}
        users={users.map((u) => ({ id: u.id, name: u.name }))}
      />
      {tasks.length === 0 && (
        <ContentCard className="mt-4">
          <EmptyState
            icon={CheckSquare}
            title={`No tasks in "${filter.replace("_", " ")}"`}
            description={filter === "today" ? "Nothing due today. Nice." : "Switch tabs or create a standalone task."}
          />
        </ContentCard>
      )}
    </div>
  );
}
