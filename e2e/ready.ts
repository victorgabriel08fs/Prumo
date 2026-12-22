import type { Page } from "@playwright/test";

/**
 * Waits until React has hydrated the page: until then a tap on a
 * server-rendered control does nothing, an effect that corrects the page (the
 * account's theme) has not run, and a streamed block may exist twice (the
 * hidden copy React is about to reveal). `page.goto` returns before that.
 *
 * It reads React's own tree (the root and every Suspense or Activity boundary
 * keep a `dehydrated` state until they hydrate). A page without React (a
 * plain response, JavaScript off) is ready as it is.
 */
export async function waitUntilHydrated(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      // Right after a full load the scripts may not have run yet.
      if (document.readyState !== "complete") return false;
      if (!("__next_f" in window)) return true;
      if (document.querySelector('[hidden][id^="S:"]')) return false;
      type Fiber = {
        child: Fiber | null;
        sibling: Fiber | null;
        return: Fiber | null;
        memoizedState: { isDehydrated?: boolean; dehydrated?: unknown } | null;
        stateNode: { current: Fiber };
      };
      const key = Object.keys(document).find((name) =>
        name.startsWith("__reactContainer$"),
      );
      if (!key) return false;
      const root = (document as unknown as Record<string, Fiber>)[key].stateNode
        .current;
      if (root.memoizedState?.isDehydrated) return false;
      for (let fiber: Fiber | null = root; fiber; ) {
        if (fiber.memoizedState?.dehydrated) return false;
        if (fiber.child) {
          fiber = fiber.child;
          continue;
        }
        while (fiber && !fiber.sibling) fiber = fiber.return;
        fiber = fiber?.sibling ?? null;
      }
      return true;
    },
    undefined,
    { timeout: 30_000 },
  );
}
