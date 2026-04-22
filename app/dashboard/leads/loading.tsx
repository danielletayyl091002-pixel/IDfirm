import { SkeletonHeader, SkeletonRows } from "@/components/ui/skeleton-rows";

export default function LeadsLoading() {
  return (
    <div>
      <SkeletonHeader />
      <SkeletonRows columns={7} rows={8} columnWidths={["w-24", "w-48", "w-24", "w-20", "w-20", "w-24", "w-16"]} />
    </div>
  );
}
