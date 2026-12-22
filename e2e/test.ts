import {
  type Browser,
  type BrowserContext,
  test as base,
  type Page,
} from "@playwright/test";
import { waitUntilHydrated } from "./ready";

export * from "@playwright/test";

/**
 * The suite's `test`: the same as Playwright's, but `page.goto` and
 * `page.reload` also wait for React to hydrate (see ready.ts). Without that a
 * tap right after the load is lost, a strict locator may find the server's copy
 * and the client's, and the account's theme is applied after it was read.
 *
 * It wraps `browser.newContext`, so it covers the `page` fixture, the contexts
 * a spec opens itself and every new tab of them. Specs import `test` and
 * `expect` from here. A full load started by a tap (signing in or out) does not
 * go through `goto`: call `waitUntilHydrated` before typing on the page it opens.
 */
export const test = base.extend<object, { hydratedNavigation: undefined }>({
  hydratedNavigation: [
    async ({ browser }, use) => {
      const restore = patchBrowser(browser);
      await use(undefined);
      restore();
    },
    { scope: "worker", auto: true },
  ],
});

const patched = new WeakSet<Page>();

function patchPage(page: Page): void {
  if (patched.has(page)) return;
  patched.add(page);
  const goto = page.goto.bind(page);
  const reload = page.reload.bind(page);
  page.goto = async (url, options) => {
    const response = await goto(url, options);
    await waitUntilHydrated(page);
    return response;
  };
  page.reload = async (options) => {
    const response = await reload(options);
    await waitUntilHydrated(page);
    return response;
  };
}

function patchContext(context: BrowserContext): void {
  context.on("page", patchPage);
  const newPage = context.newPage.bind(context);
  context.newPage = async () => {
    const page = await newPage();
    patchPage(page);
    return page;
  };
}

function patchBrowser(browser: Browser): () => void {
  const newContext = browser.newContext;
  browser.newContext = async (options) => {
    const context = await newContext.call(browser, options);
    patchContext(context);
    return context;
  };
  return () => {
    browser.newContext = newContext;
  };
}
