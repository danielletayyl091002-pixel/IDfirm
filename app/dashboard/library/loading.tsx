import { SkeletonHeader, SkeletonRows } from "@/components/ui/skeleton-rows";

export default function LibraryLoading() {
  return (
    <div>
      <SkeletonHeader />
      <SkeletonRows columns={8} rows={8} />
    </div>
  );
}
