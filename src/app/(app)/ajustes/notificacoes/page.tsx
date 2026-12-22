import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/page-header";
import { AssistantReminderSettings } from "@/components/push/assistant-reminder-settings";
import { PushSettings } from "@/components/push/push-settings";
import { ReminderSettings } from "@/components/push/reminder-settings";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { getAssistantAccess } from "@/server/assistant-gate";
import { requireUser } from "@/server/dal";
import { getAssistantReminderSettings } from "@/server/domain/assistant-reminders";
import { getUserContext } from "@/server/domain/context";
import { getNotificationPreferences } from "@/server/domain/preferences";
import { countPushDevices } from "@/server/domain/push";
import { isFlagEnabled } from "@/server/flags";
import { vapidKeys } from "@/server/push";

export const metadata: Metadata = { title: "Notificações" };

/**
 * Ajustes › Notificações (doc 02 §6.14), behind the notificacoes_push flag:
 * notifications on this device and the number on the app icon, then the
 * notices of the daily job, the Assistente's (only with its flag and a
 * current consent) and whether they show amounts. The device switch
 * is per device (the browser knows its state, so it renders there); the
 * notices are per person, for every device.
 */
export default function NotificacoesPage() {
  return (
    <div className="flex flex-col gap-7">
      <PageHeader
        title="Notificações"
        back={{ href: "/ajustes", label: "Ajustes" }}
      />
      <Suspense fallback={<NotificationsSkeleton />}>
        <Notifications />
      </Suspense>
    </div>
  );
}

async function Notifications() {
  const user = await requireUser();
  if (!(await isFlagEnabled("notificacoes_push", user.id))) notFound();
  const [ctx, preferences, devices, nonBusinessDue, bell, assistant] =
    await Promise.all([
      getUserContext(user.id),
      getNotificationPreferences(user.id),
      countPushDevices(user.id),
      isFlagEnabled("alerta_dia_nao_util", user.id),
      isFlagEnabled("central_notificacoes", user.id),
      getAssistantAccess(user.id),
    ]);
  const assistantSettings = assistant.ready
    ? await getAssistantReminderSettings(user.id)
    : null;
  // Only the public half reaches the browser.
  const publicKey = vapidKeys()?.publicKey ?? null;

  return (
    <>
      <PushSettings publicKey={publicKey} isAdmin={user.role === "admin"} />
      <ReminderSettings
        initial={preferences}
        monthStartDay={ctx.monthStartDay}
        devices={devices}
        nonBusinessDue={nonBusinessDue}
        bell={bell}
        assistant={
          assistantSettings ? (
            <AssistantReminderSettings
              initial={assistantSettings}
              devices={devices}
              bell={bell}
            />
          ) : null
        }
      />
    </>
  );
}

function NotificationsSkeleton() {
  return (
    <LoadingRegion className="flex flex-col gap-7">
      {/* Neste aparelho: 36 + 64 + the note below the card */}
      <Skeleton className="h-35 rounded-2xl" />
      {/* Avisos: 36 + 8 rows (Vencimento em dia não útil included: the
          flag needs the session, which a fallback cannot wait for), the
          lead time of Contas a vencer (on by default) and the note: between
          360 px and 430 px, and the desktop; the reserve's row adds 80 on a
          phone and 64 on the desktop */}
      <Skeleton className="h-209.5 rounded-2xl sm:h-166" />
      {/* Privacidade: 36 + one row with a long hint */}
      <Skeleton className="h-37 rounded-2xl sm:h-25" />
    </LoadingRegion>
  );
}
