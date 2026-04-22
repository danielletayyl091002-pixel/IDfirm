import { SkeletonHeader, SkeletonRows } from "@/components/ui/skeleton-rows";

export default function VendorsLoading() {
  return (
    <div>
      <SkeletonHeader />
      <SkeletonRows columns={7} rows={6} columnWidths={["w-40", "w-24", "w-12", "w-20", "w-40", "w-24", "w-16"]} />
    </div>
  );
}
