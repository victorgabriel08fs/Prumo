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
        <Skeleton className="h-[162px] rounded-card" />
        <Skeleton className="h-[136px] rounded-card" />
        <Skeleton className="h-[156px] rounded-card" />
      </div>
      <Skeleton className="h-64 rounded-card" />
    </LoadingRegion>
  );
}

/** Screens whose title is only known with the data (category, reserve). */
function StackedSkeleton({ left, right }: { left: string[]; right: string[] }) {
  return (
    <LoadingRegion className="flex flex-col gap-4">
      <HeaderSkeleton />
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        {[left, right].map((column) => (
          <div key={column.join()} className="flex flex-col gap-4">
            {column.map((height) => (
              <Skeleton key={height} className={`${height} rounded-card`} />
            ))}
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

export function OpportunitySkeleton() {
  return (
    <StackedSkeleton left={["h-[405px]", "h-[195px]"]} right={["h-[401px]"]} />
  );
}

export function ReserveSkeleton() {
  return <StackedSkeleton left={["h-[173px]"]} right={["h-[463px]"]} />;
}
