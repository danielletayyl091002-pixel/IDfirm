import { SkeletonHeader, SkeletonRows } from "@/components/ui/skeleton-rows";

export default function CommsLoading() {
  return (
    <div>
      <SkeletonHeader />
      <SkeletonRows columns={6} rows={8} columnWidths={["w-24", "w-40", "w-16", "w-20", "w-80", "w-16"]} />
    </div>
  );
}
