import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { VehiclesOverview } from "@/components/vehicles/vehicles-overview";
import { requireUser } from "@/server/dal";
import { getUserContext } from "@/server/domain/context";
import { fillUpFormData, listVehicles } from "@/server/domain/vehicles";
import { isFlagEnabled } from "@/server/flags";

export const metadata: Metadata = { title: "Veículos" };

/**
 * Veículos (doc 02 §6.21): the person's vehicles with their consumption.
 * Behind the flag `veiculos`: with it off the page does not exist.
 * `?abastecer` (the "+" menu's "Abastecer") opens a new fill-up.
 */
export default function VeiculosPage({ searchParams }: PageProps<"/veiculos">) {
  return (
    <div className="flex flex-col gap-7">
      <Suspense fallback={<VehiclesSkeleton />}>
        <Vehicles searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Vehicles({
  searchParams,
}: {
  searchParams: PageProps<"/veiculos">["searchParams"];
}) {
  const user = await requireUser();
  if (!(await isFlagEnabled("veiculos", user.id))) notFound();
  const [query, ctx] = await Promise.all([
    searchParams,
    getUserContext(user.id),
  ]);
  const vehicles = await listVehicles(ctx);
  const formData =
    query.abastecer !== undefined && vehicles.length > 0
      ? await fillUpFormData(ctx, vehicles)
      : null;
  return (
    <VehiclesOverview
      vehicles={vehicles}
      todayIso={ctx.todayIso}
      formData={formData}
    />
  );
}

/** Header and two vehicles (§5.17). */
function VehiclesSkeleton() {
  return (
    <LoadingRegion className="flex flex-col gap-7">
      <div className="flex flex-col pt-[env(safe-area-inset-top)]">
        <div className="flex h-13 items-center justify-end">
          <Skeleton className="h-9 w-36 rounded-control" />
        </div>
        <Skeleton className="h-8.5 w-40 rounded-chip" />
      </div>
      <Skeleton className="h-36 rounded-2xl" />
    </LoadingRegion>
  );
}
