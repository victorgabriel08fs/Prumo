import { ReserveReminderSwitch } from "@/components/planning/savings/reserve-reminder-switch";
import { getNotificationPreferences } from "@/server/domain/preferences";
import { countPushDevices } from "@/server/domain/push";
import { getFlags } from "@/server/flags";

/**
 * "Lembrar no dia do salário" on the reserve's screen (doc 02 §6.22). A
 * Server Component: give it the session's user id. Nothing without
 * notificacoes_push, which the daily job needs to send it.
 */
export async function ReserveReminder({ userId }: { userId: string }) {
  const flags = await getFlags(userId);
  if (!flags.notificacoes_push) return null;
  const [preferences, devices] = await Promise.all([
    getNotificationPreferences(userId),
    countPushDevices(userId),
  ]);
  return (
    <ReserveReminderSwitch
      initial={preferences.events.reserve_payday}
      // The bell keeps the notice even without a device.
      reachable={devices > 0 || flags.central_notificacoes}
    />
  );
}
