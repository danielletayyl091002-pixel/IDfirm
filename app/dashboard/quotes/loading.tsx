import { SkeletonHeader, SkeletonRows } from "@/components/ui/skeleton-rows";

export default function QuotesLoading() {
  return (
    <div>
      <SkeletonHeader />
      <SkeletonRows columns={8} rows={6} columnWidths={["w-24", "w-40", "w-12", "w-20", "w-20", "w-20", "w-20", "w-16"]} />
    </div>
  );
}
