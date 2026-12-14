import { type ReactNode, Suspense } from "react";
import { AdminNavItem } from "@/components/admin/admin-nav-item";
import { BottomNav, BottomNavView } from "@/components/app/bottom-nav";
import { SideNav, SideNavView } from "@/components/app/side-nav";
import { ThemeAccount } from "@/components/app/theme-account";
import { AssistantNavItem } from "@/components/assistant/assistant-nav-item";
import { FlagsProvider } from "@/components/flags/flags-provider";
import { IdleLockLoader } from "@/components/lock/idle-lock-loader";
import { NotificationsLoader } from "@/components/notifications/notifications-loader";
import { NotificationsNavItem } from "@/components/notifications/notifications-nav-item";
import { PushLoader } from "@/components/push/push-loader";
import { QuickAddLoader } from "@/components/quick-add/quick-add-loader";
import {
  QuickAddFab,
  QuickAddSidebarButton,
} from "@/components/quick-add/quick-add-trigger";
import { SharedNavItem } from "@/components/sharing/shared-nav-item";
import { TipsLoader } from "@/components/tips/tips-loader";
import { VehiclesNavItem } from "@/components/vehicles/vehicles-nav-item";
import { getViewerFlags } from "@/server/dal";

/**
 * Signed-in shell (doc 02 §4.2, §4.5): sidebar from lg, tab bar below it.
 * No session read here — every page checks it inside its own <Suspense>, so
 * this shell prerenders. The navs read the pathname, which suspends on
 * dynamic params; their fallbacks are the same navs with nothing selected.
 *
 * Quick add ("Nova transação", §6.5): the "+" triggers only flip a client
 * store, so they work from the first paint; the sheet itself streams in
 * through QuickAddLoader, which checks the session inside its own boundary.
 * ThemeAccount does the same for the account's theme (§6.14).
 * Tips (§6.16) stream in the same way, through TipsLoader, and so does the
 * device's notifications sync and app icon number (PushLoader) and the
 * notification center (NotificationsLoader; its bell and sidebar item only
 * flip a client store, like the quick-add triggers).
 *
 * The idle lock (doc 01 §11.3) streams in the same way, through
 * IdleLockLoader: the layer that covers the screen when the session locks.
 *
 * Feature flags (doc 01 §11.10): the promise starts here without being
 * awaited, so the shell still prerenders; Client Components unwrap it with
 * useFlag() inside their own <Suspense>.
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  const sidebarButton = <QuickAddSidebarButton />;
  const fab = <QuickAddFab />;
  // "Administração" in the sidebar: the session decides, in its own boundary.
  const adminItem = (
    <Suspense fallback={null}>
      <AdminNavItem />
    </Suspense>
  );

  // "Notificações" in the sidebar (central_notificacoes): the flag decides,
  // in its own boundary.
  const noticesItem = (
    <Suspense fallback={null}>
      <NotificationsNavItem />
    </Suspense>
  );

  // "Compartilhado" in the sidebar (financas_compartilhadas): decided on the
  // server, in its own boundary.
  const sharedItem = (
    <Suspense fallback={null}>
      <SharedNavItem />
    </Suspense>
  );

  // "Assistente" in the sidebar (assistente_pessoal): decided on the server,
  // in its own boundary.
  const assistantItem = (
    <Suspense fallback={null}>
      <AssistantNavItem />
    </Suspense>
  );

  // "Veículos" in the sidebar (veiculos): decided on the server, in its own
  // boundary.
  const vehiclesItem = (
    <Suspense fallback={null}>
      <VehiclesNavItem />
    </Suspense>
  );

  return (
    <FlagsProvider flags={getViewerFlags()}>
      <div className="min-h-dvh lg:flex">
        <a
          href="#conteudo"
          className="sr-only z-50 rounded-control bg-surface px-4 py-3 text-headline text-primary shadow-card focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Pular para o conteúdo
        </a>
        <Suspense
          fallback={
            <SideNavView
              pathname={null}
              addButton={sidebarButton}
              extraItem={adminItem}
              noticesItem={noticesItem}
              sharedItem={sharedItem}
              assistantItem={assistantItem}
              vehiclesItem={vehiclesItem}
            />
          }
        >
          <SideNav
            addButton={sidebarButton}
            extraItem={adminItem}
            noticesItem={noticesItem}
            sharedItem={sharedItem}
            assistantItem={assistantItem}
            vehiclesItem={vehiclesItem}
          />
        </Suspense>
        <main
          id="conteudo"
          tabIndex={-1}
          className="mx-auto w-full max-w-300 min-w-0 flex-1 px-gutter pb-[calc(var(--tab-bar-h)+env(safe-area-inset-bottom)+1.5rem)] outline-none lg:pb-12"
        >
          {children}
        </main>
        <Suspense fallback={<BottomNavView pathname={null} addButton={fab} />}>
          <BottomNav addButton={fab} />
        </Suspense>
        <Suspense fallback={null}>
          <QuickAddLoader />
        </Suspense>
        <Suspense fallback={null}>
          <ThemeAccount />
        </Suspense>
        <Suspense fallback={null}>
          <TipsLoader />
        </Suspense>
        <Suspense fallback={null}>
          <PushLoader />
        </Suspense>
        <Suspense fallback={null}>
          <NotificationsLoader />
        </Suspense>
        <Suspense fallback={null}>
          <IdleLockLoader />
        </Suspense>
      </div>
    </FlagsProvider>
  );
}
