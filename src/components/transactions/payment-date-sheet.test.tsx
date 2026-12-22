import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { paymentDateChoices } from "@/lib/transactions/payment-date";
import { PaymentDateSheet } from "./payment-date-sheet";

// No DOM here: the hooks are replaced by a tiny store so the component can be
// called as a function, its tree read and its handlers fired.
const hooks = vi.hoisted(() => ({
  state: [] as unknown[],
  cursor: 0,
}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useId: () => ":r0:",
  useRef: () => ({ current: null }),
  useState: (initial: unknown) => {
    const index = hooks.cursor++;
    if (!(index in hooks.state)) hooks.state[index] = initial;
    return [
      hooks.state[index],
      (next: unknown) => {
        hooks.state[index] = next;
      },
    ];
  },
}));
// The sheet itself is Radix in a portal: only its parts matter here.
vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({ children }: { children: ReactNode }) => children,
  SheetContent: () => null,
}));

type Node = ReactElement<Record<string, unknown>>;

function walk(node: unknown, visit: (element: Node) => void) {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit);
    return;
  }
  if (!node || typeof node !== "object" || !("props" in node)) return;
  const element = node as Node;
  visit(element);
  walk(element.props.children, visit);
  walk(element.props.footer, visit);
}

const props = (patch: Partial<Parameters<typeof PaymentDateSheet>[0]> = {}) => {
  const input = { occurredOn: "2026-12-12", today: "2026-12-18" };
  const choices = paymentDateChoices({ ...input, recurring: true });
  if (!choices) throw new Error("sem escolhas");
  return {
    open: true,
    onOpenChange: vi.fn(),
    ...input,
    choices,
    onConfirm: vi.fn(),
    ...patch,
  };
};

/** Renders once; `all` collects every element of the tree (sheet content too). */
function render(p: ReturnType<typeof props>) {
  hooks.cursor = 0;
  const root = PaymentDateSheet(p) as Node;
  const content = (root.props.children ?? root) as Node;
  const sheet = (Array.isArray(content) ? content[0] : content) as Node;
  const found: Node[] = [];
  walk(sheet, (element) => found.push(element));
  // SheetContent is mocked away: read its props from the element instead.
  const contentElement = found.find((e) => e.props.title) as Node;
  const all: Node[] = [];
  walk(contentElement, (element) => all.push(element));
  const text = (node: unknown): string =>
    typeof node === "string"
      ? node
      : Array.isArray(node)
        ? node.map(text).join("")
        : node && typeof node === "object" && "props" in node
          ? text((node as Node).props.children)
          : "";
  return {
    title: contentElement.props.title as string,
    description: contentElement.props.description as string,
    all,
    text,
    radios: all.filter((e) => e.props.type === "radio"),
    labels: all.filter((e) => e.type === "label").map((e) => text(e)),
    button: (name: string) =>
      all.find((e) => e.type !== "label" && text(e.props.children) === name),
    error: () =>
      all.find((e) => e.props.id === ":r0:-error")?.props.children as
        | string
        | undefined,
  };
}

beforeEach(() => {
  hooks.state = [];
  hooks.cursor = 0;
});

describe("PaymentDateSheet", () => {
  it("asks when it was paid and says the day it was scheduled", () => {
    const view = render(props());
    expect(view.title).toBe("Quando foi o pagamento?");
    expect(view.description).toBe("Esta conta estava marcada para 12/dez.");
    expect(view.labels).toEqual([
      "Dia do registro · 12/dezSugerido",
      "Hoje · 18/dez",
      "Outra data",
    ]);
  });

  it("suggests the record's day for a fixed bill, today for a variable one", () => {
    const fixed = render(props());
    expect(fixed.radios.map((r) => r.props.checked)).toEqual([
      true,
      false,
      false,
    ]);
    hooks.state = [];
    const input = { occurredOn: "2026-12-12", today: "2026-12-18" };
    const choices = paymentDateChoices({ ...input, recurring: false });
    const variable = render(props({ choices: choices ?? undefined } as never));
    expect(variable.radios.map((r) => r.props.checked)).toEqual([
      false,
      true,
      false,
    ]);
    expect(variable.labels[1]).toContain("Sugerido");
  });

  it("hides the record's day when the item is in the future", () => {
    const input = { occurredOn: "2026-12-25", today: "2026-12-18" };
    const choices = paymentDateChoices({ ...input, recurring: true });
    const view = render(
      props({ ...input, choices: choices ?? undefined } as never),
    );
    expect(view.labels).toEqual(["Hoje · 18/dezSugerido", "Outra data"]);
    expect(view.labels.join()).not.toContain("Dia do registro");
  });

  it("confirms with the suggested date", () => {
    const p = props();
    const view = render(p);
    (view.button("Confirmar pagamento")?.props.onClick as () => void)();
    expect(p.onConfirm).toHaveBeenCalledWith("2026-12-12");
  });

  it("confirms with today when it is chosen", () => {
    const p = props();
    const view = render(p);
    (view.radios[1]?.props.onChange as () => void)();
    const next = render(p);
    (next.button("Confirmar pagamento")?.props.onClick as () => void)();
    expect(p.onConfirm).toHaveBeenCalledWith("2026-12-18");
  });

  it("asks for a date when 'Outra data' is empty", () => {
    const p = props();
    (render(p).radios[2]?.props.onChange as () => void)();
    const other = render(p);
    const input = other.all.find((e) => e.props.type === "date") as Node;
    expect(input.props.max).toBe("2026-12-18");
    (input.props.onChange as (e: unknown) => void)({ target: { value: "" } });
    (render(p).button("Confirmar pagamento")?.props.onClick as () => void)();
    expect(p.onConfirm).not.toHaveBeenCalled();
    expect(render(p).error()).toBe("Escolha uma data.");
  });

  it("refuses a future 'Outra data'", () => {
    const p = props();
    (render(p).radios[2]?.props.onChange as () => void)();
    const input = render(p).all.find((e) => e.props.type === "date") as Node;
    (input.props.onChange as (e: unknown) => void)({
      target: { value: "2026-12-19" },
    });
    (render(p).button("Confirmar pagamento")?.props.onClick as () => void)();
    expect(p.onConfirm).not.toHaveBeenCalled();
    expect(render(p).error()).toBe("Escolha uma data até hoje.");
  });

  it("confirms an 'Outra data' up to today", () => {
    const p = props();
    (render(p).radios[2]?.props.onChange as () => void)();
    const input = render(p).all.find((e) => e.props.type === "date") as Node;
    (input.props.onChange as (e: unknown) => void)({
      target: { value: "2026-12-15" },
    });
    (render(p).button("Confirmar pagamento")?.props.onClick as () => void)();
    expect(p.onConfirm).toHaveBeenCalledWith("2026-12-15");
  });

  it("cancels without confirming", () => {
    const p = props();
    (render(p).button("Cancelar")?.props.onClick as () => void)();
    expect(p.onOpenChange).toHaveBeenCalledWith(false);
    expect(p.onConfirm).not.toHaveBeenCalled();
  });

  describe("several at once", () => {
    const batch = { count: 3, hasFuture: false, hasLocked: false };

    it("speaks of all of them and confirms each one's own day", () => {
      const p = props({ batch });
      const view = render(p);
      expect(view.title).toBe("Quando foi o pagamento?");
      expect(view.description).toBe(
        "A data vale para os 3 lançamentos selecionados.",
      );
      expect(view.labels).toEqual([
        "Dia do registro de cada umSugerido",
        "Hoje · 18/dez",
        "Outra data",
      ]);
      (view.button("Confirmar pagamento")?.props.onClick as () => void)();
      expect(p.onConfirm).toHaveBeenCalledWith(null);
    });

    it("warns about future dates only on the record's day", () => {
      const p = props({ batch: { ...batch, hasFuture: true } });
      const warning = (view: ReturnType<typeof render>) =>
        view.all.some(
          (e) =>
            view.text(e.props.children) ===
            "Os que têm data no futuro ficam com a data de hoje.",
        );
      const view = render(p);
      expect(warning(view)).toBe(true);
      (view.radios[1]?.props.onChange as () => void)();
      const next = render(p);
      expect(warning(next)).toBe(false);
      (next.button("Confirmar pagamento")?.props.onClick as () => void)();
      expect(p.onConfirm).toHaveBeenCalledWith("2026-12-18");
    });

    it("says which ones keep their date", () => {
      const view = render(props({ batch: { ...batch, hasLocked: true } }));
      expect(view.description).toContain(
        "Cartão, parcelas e pagamentos de fatura mantêm a data do registro.",
      );
    });
  });
});
