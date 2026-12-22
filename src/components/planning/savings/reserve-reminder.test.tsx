// "Lembrar no dia do salário" (doc 02 §6.22): copy and states.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/actions/savings", () => ({
  setReserveReminderAction: vi.fn(),
}));

const { ReserveReminderSwitch } = await import("./reserve-reminder-switch");

const render = (initial: boolean, reachable: boolean) =>
  renderToStaticMarkup(
    <ReserveReminderSwitch initial={initial} reachable={reachable} />,
  );

describe("ReserveReminderSwitch", () => {
  it("is a switch that starts as the account saved it", () => {
    expect(render(false, true)).toContain("Lembrar no dia do salário");
    expect(render(false, true)).toContain('aria-checked="false"');
    expect(render(true, true)).toContain('aria-checked="true"');
  });

  it("points at the notifications only when on and nothing receives it", () => {
    expect(render(true, false)).toContain('href="/ajustes/notificacoes"');
    expect(render(true, true)).not.toContain("/ajustes/notificacoes");
    expect(render(false, false)).not.toContain("/ajustes/notificacoes");
  });
});
