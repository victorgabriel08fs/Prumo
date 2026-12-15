"use client";

import { Suspense } from "react";
import { RouteTabs } from "@/components/app/route-tabs";
import { SegmentedLinks } from "@/components/ui/segmented-control";

const TABS = [
  { href: "/assistente", label: "Resumo" },
  { href: "/assistente/humor", label: "Humor" },
  { href: "/assistente/sono", label: "Sono" },
  { href: "/assistente/habitos", label: "Hábitos" },
  { href: "/assistente/metas", label: "Metas" },
  { href: "/assistente/diario", label: "Diário" },
];

export const ASSISTANT_TAB_HREFS = TABS.map((tab) => tab.href);

const LABEL = "Seções do Assistente";

/**
 * The Assistente's sections as route links (not a tablist: each one is a
 * page). Sticks right under the compact header bar while the page scrolls.
 */
export function AssistantTabs() {
  return (
    <div className="sticky top-[calc(3.25rem+env(safe-area-inset-top))] z-9 -mx-gutter bg-bar px-gutter py-2 backdrop-blur-lg">
      <Suspense
        fallback={
          <SegmentedLinks
            items={TABS}
            activeHref={null}
            ariaLabel={LABEL}
            fit="content"
          />
        }
      >
        <RouteTabs items={TABS} ariaLabel={LABEL} fit="content" />
      </Suspense>
    </div>
  );
}
