import { SkeletonHeader, SkeletonRows } from "@/components/ui/skeleton-rows";

export default function DashboardLoading() {
  return (
    <div>
      <SkeletonHeader />
      <SkeletonRows rows={5} columns={4} />
    </div>
  );
}
