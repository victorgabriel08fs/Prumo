import { type ReactNode, Suspense } from "react";
import {
  AssistantShell,
  AssistantShellSkeleton,
} from "@/components/assistant/assistant-shell";

/**
 * Assistente (doc 02 §6.21): one title and the tabs Resumo, Humor, Sono,
 * Hábitos, Metas and Diário, kept in the layout so the thumb slides. The
 * route group leaves out the stacked screens (/assistente/habitos/[id], /assistente/metas/[id],
 * /assistente/diario/[dia]).
 */
export default function AssistenteLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<AssistantShellSkeleton />}>
      <AssistantShell>{children}</AssistantShell>
    </Suspense>
  );
}
