"use client";

import { PiggyBank } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { toast } from "sonner";
import { SettingRow } from "@/components/app/setting-row";
import {
  actionErrorMessage,
  NETWORK_ERROR,
} from "@/components/transactions/action-result";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { setReserveReminderAction } from "@/server/actions/savings";

/**
 * The switch, saved on each tap and back where it was if it does not save.
 * Without a device or the bell (`reachable` false) it says where to turn the
 * notifications on.
 */
export function ReserveReminderSwitch({
  initial,
  reachable,
}: {
  initial: boolean;
  reachable: boolean;
}) {
  const id = useId();
  const [on, setOn] = useState(initial);
  const [pending, setPending] = useState(false);

  async function change(next: boolean) {
    if (pending) return;
    setPending(true);
    setOn(next);
    const fail = (message: string) => {
      setOn(!next);
      toast.error(message, {
        action: { label: "Tentar de novo", onClick: () => void change(next) },
      });
    };
    try {
      const message = actionErrorMessage(
        await setReserveReminderAction({ enabled: next }),
      );
      if (message) fail(message);
    } catch {
      fail(NETWORK_ERROR);
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="p-0">
      <SettingRow
        id={id}
        icon={PiggyBank}
        label="Lembrar no dia do salário"
        description="Um aviso por mês, se você ainda não tiver guardado o planejado."
        control={
          <Switch
            checked={on}
            onCheckedChange={(next) => void change(next)}
            labelledBy={`${id}-label`}
            describedBy={`${id}-hint`}
          />
        }
      />
      {on && !reachable ? (
        <p className="border-t border-border px-4 py-2 text-caption text-fg-2">
          Nenhum aparelho recebe ainda.{" "}
          <Link
            href="/ajustes/notificacoes"
            className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-2 hover:underline"
          >
            Ligar em Ajustes › Notificações
          </Link>
        </p>
      ) : null}
    </Card>
  );
}
