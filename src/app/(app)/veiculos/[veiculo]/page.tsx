import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { VehicleDetail } from "@/components/vehicles/vehicle-detail";
import { requireUser } from "@/server/dal";
import { getUserContext } from "@/server/domain/context";
import { DomainError } from "@/server/domain/errors";
import { fillUpFormData, getVehicleDetail } from "@/server/domain/vehicles";
import { isFlagEnabled } from "@/server/flags";

export const metadata: Metadata = { title: "Veículo" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A vehicle (doc 02 §6.21): consumption, the dashboard range's accuracy,
 * calculators, spending by month and the fill-ups. Only its owner sees it;
 * anyone else gets the same "Veículo não encontrado" as a broken link.
 */
export default function VeiculoPage({
  params,
  searchParams,
}: PageProps<"/veiculos/[veiculo]">) {
  return (
    <div className="flex flex-col gap-7">
      <Suspense fallback={<VehicleSkeleton />}>
        <Vehicle params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Vehicle({
  params,
  searchParams,
}: {
  params: PageProps<"/veiculos/[veiculo]">["params"];
  searchParams: PageProps<"/veiculos/[veiculo]">["searchParams"];
}) {
  const user = await requireUser();
  if (!(await isFlagEnabled("veiculos", user.id))) notFound();
  const [{ veiculo }, query, ctx] = await Promise.all([
    params,
    searchParams,
    getUserContext(user.id),
  ]);
  if (!UUID.test(veiculo)) return <Missing />;
  let vehicle: Awaited<ReturnType<typeof getVehicleDetail>>;
  try {
    vehicle = await getVehicleDetail(ctx, veiculo);
  } catch (error) {
    if (error instanceof DomainError) return <Missing />;
    throw error;
  }
  const formData = await fillUpFormData(ctx, [vehicle]);
  return (
    <VehicleDetail
      vehicle={vehicle}
      formData={formData}
      todayIso={ctx.todayIso}
      startFillUp={query.abastecer !== undefined}
    />
  );
}

function Missing() {
  return (
    <>
      <PageHeader
        title="Veículo"
        back={{ href: "/veiculos", label: "Veículos" }}
      />
      <EmptyState
        icon={<SearchX />}
        title="Veículo não encontrado"
        description="Ele pode ter sido excluído, ou o link está incompleto."
        action={
          <Button asChild variant="tonal">
            <Link href="/veiculos">Ver veículos</Link>
          </Button>
        }
      />
    </>
  );
}

/** Header, the four tiles, two cards and a day of fill-ups (§5.17). */
function VehicleSkeleton() {
  return (
    <LoadingRegion className="flex flex-col gap-7">
      <div className="flex flex-col pt-[env(safe-area-inset-top)]">
        <div className="flex h-13 items-center justify-between">
          <Skeleton className="h-6 w-28 rounded-chip" />
          <div className="flex gap-2">
            <Skeleton className="size-11 rounded-full" />
            <Skeleton className="h-9 w-32 rounded-control" />
          </div>
        </div>
        <Skeleton className="h-8.5 w-40 rounded-chip" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-28 rounded-card" />
        <Skeleton className="h-28 rounded-card" />
        <Skeleton className="h-28 rounded-card" />
        <Skeleton className="h-28 rounded-card" />
      </div>
      <Skeleton className="h-56 rounded-card min-[27rem]:h-51.5 lg:h-46" />
      <Skeleton className="h-24 rounded-card" />
      <Skeleton className="h-104 rounded-card min-[27rem]:h-100 lg:h-94" />
      <Skeleton className="h-40 rounded-card" />
    </LoadingRegion>
  );
}
