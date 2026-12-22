import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";

/** Header of a stacked screen: the back row and the title. */
function HeaderSkeleton() {
  return (
    <div className="flex flex-col pt-[env(safe-area-inset-top)]">
      <div className="flex h-13 items-center">
        <Skeleton className="h-6 w-20 rounded-chip" />
      </div>
      <Skeleton className="h-8.5 w-48 rounded-chip" />
    </div>
  );
}

export function SavingsSkeleton() {
  return (
    <LoadingRegion className="grid gap-7 lg:grid-cols-2 lg:items-start">
      <div className="flex flex-col gap-7">
        <Skeleton className="h-36 rounded-card" />
        <Skeleton className="h-28 rounded-card" />
        <Skeleton className="h-64 rounded-card" />
      </div>
      <Skeleton className="h-64 rounded-card" />
    </LoadingRegion>
  );
}

/** Screens whose title is only known with the data (category, reserve). */
export function StackedSkeleton() {
  return (
    <LoadingRegion className="flex flex-col gap-4">
      <HeaderSkeleton />
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Skeleton className="h-80 rounded-card" />
        <Skeleton className="h-96 rounded-card" />
      </div>
    </LoadingRegion>
  );
}
