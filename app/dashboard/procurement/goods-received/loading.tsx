import { SkeletonHeader, SkeletonRows } from "@/components/ui/skeleton-rows";

export default function Loading() {
  return (
    <div>
      <SkeletonHeader />
      <SkeletonRows columns={6} rows={6} />
    </div>
  );
}
