import { condominioMonth as monthOf } from "../scripts/demo-dates";
import { parse } from "../src/lib/finance";
import { expect, type Page } from "./test";

// Demo credentials created by `npm run demo` (local database only), and the
// session the setup project saves for the other tests.
export const EMAIL = "demo@meu-finan.local";
export const PASSWORD = "meu-finan-demo";
export const OWNER_STATE = "e2e/.auth/owner.json";
/** The passkey the setup registers for the demo administrator (CDP format). */
export const OWNER_PASSKEY = "e2e/.auth/owner-passkey.json";

/** A regular account (not an administrator) with its own data. */
export const BRUNO_EMAIL = "bruno@meu-finan.local";
export const BRUNO_PASSWORD = "meu-finan-bruno";
/** His session, saved by the setup project for compartilhado.spec.ts. */
export const BRUNO_STATE = "e2e/.auth/bruno.json";

/**
 * A regular account from before the terms of use (no accepted version): the
 * DAL sends her to /aceitar-termos. No finances.
 */
export const DANI_EMAIL = "dani@meu-finan.local";
export const DANI_PASSWORD = "meu-finan-dani";

/**
 * Resolves once a Server Action carrying `text` (a tip id, say) got its
 * answer. Start it before the click: a full navigation right after a click
 * would cancel the request.
 */
export function actionSaved(page: Page, text: string) {
  return page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.request().headers()["next-action"] !== undefined &&
      (response.request().postData() ?? "").includes(text),
  );
}

/**
 * Turns the tip balloons on or off in Ajustes › Preferências, waiting for the
 * change to be saved (a navigation right after would cancel the request).
 */
export async function setTips(page: Page, on: boolean): Promise<void> {
  await page.goto("/ajustes/preferencias");
  const toggle = page.getByRole("switch", { name: "Mostrar dicas nas telas" });
  await expect(toggle).toBeVisible({ timeout: 30_000 });
  if ((await toggle.getAttribute("aria-checked")) !== String(on)) {
    await Promise.all([actionSaved(page, `"off":${!on}`), toggle.click()]);
  }
  await expect(toggle).toHaveAttribute("aria-checked", String(on));
}

/**
 * A regular account with the idle lock on (flag bloqueio_inatividade). Only
 * bloqueio-inatividade.spec.ts signs in with it.
 */
export const LIA_EMAIL = "lia@meu-finan.local";
export const LIA_PASSWORD = "meu-finan-lia";
/** Lia's unlock PIN (scripts/demo.ts stores it). */
export const LIA_PIN = "731946";

/**
 * The month name ("novembro") of a `YYYY-MM`, as the screens write it in
 * descriptions like "Sobra de novembro".
 */
export function monthNamePtBr(ym: string): string {
  const [year, month] = ym.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 15)));
}

/**
 * The Retrospectiva invite (recap-invite.tsx) opens by itself on the Início in
 * the first 7 days of a month; the e2e marks every month as seen. The key is
 * `recapStorageKey` in src/components/recap/model.ts (not imported: it pulls
 * in the components). "9999-12" is always >= the month being asked about.
 */
export async function markRecapSeen(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const response = await fetch("/api/auth/get-session");
    const { user } = await response.json();
    localStorage.setItem(`meu-finan:retrospectiva-vista:${user.id}`, "9999-12");
  });
}

/**
 * `YYYY-MM` of the month the demo's pending Condomínio falls in. Near the end
 * of a month the next Saturday is already in the next one, and the Extrato
 * lists one month at a time. "Today" is the one in São Paulo, like the demo's.
 */
export function condominioMonth(): string {
  const today = new Date().toLocaleDateString("sv-SE", {
    timeZone: "America/Sao_Paulo",
  });
  return monthOf(parse(today));
}

/**
 * `YYYY-MM` of yesterday in São Paulo, for what a spec saves as "Ontem": on
 * day 1 it is in last month, and the Extrato lists one month at a time.
 */
export function yesterdayMonth(): string {
  return new Date(Date.now() - 24 * 60 * 60 * 1000)
    .toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })
    .slice(0, 7);
}

/**
 * A regular account with the Assistente's flag but no consent yet: every page
 * of the area sends her to /assistente/autorizar. No finances. Only
 * assistente-consentimento.spec.ts signs in with it (it authorizes and
 * revokes).
 */
export const RAFA_EMAIL = "rafa@meu-finan.local";
export const RAFA_PASSWORD = "meu-finan-rafa";

/**
 * A regular account with the Assistente's flag and a consent to the text of
 * 2026-12-06, older than the marks of "Quando você gasta": the gate shows the
 * change. No finances. Only assistente-gatilhos.spec.ts signs in with it.
 */
export const TEO_EMAIL = "teo@meu-finan.local";
export const TEO_PASSWORD = "meu-finan-teo";
