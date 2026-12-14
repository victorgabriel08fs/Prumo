import { VehiclesSideNavLink } from "@/components/app/side-nav";
import { getSession } from "@/server/dal";
import { isFlagEnabled } from "@/server/flags";

/**
 * "Veículos" in the desktop sidebar, only with the flag `veiculos`. Reads
 * the session, so the app shell renders it inside <Suspense>.
 */
export async function VehiclesNavItem() {
  const session = await getSession();
  if (!session) return null;
  const enabled = await isFlagEnabled("veiculos", session.user.id);
  return enabled ? <VehiclesSideNavLink /> : null;
}
