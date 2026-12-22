import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DecimalField } from "@/components/planning/form/decimal-field";
import { RangeCompareSheet } from "./range-compare-sheet";

// No DOM here: the hooks are replaced by a tiny store so the component can be
// called as a function, its tree read and its handlers fired.
const hooks = vi.hoisted(() => ({
  state: [] as unknown[],
  cursor: 0,
}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useId: () => ":r0:",
  useState: (initial: unknown) => {
    const index = hooks.cursor++;
    if (!(index in hooks.state)) {
      hooks.state[index] = typeof initial === "function" ? initial() : initial;
    }
    return [
      hooks.state[index],
      (next: unknown) => {
        hooks.state[index] =
          typeof next === "function" ? next(hooks.state[index]) : next;
      },
    ];
  },
}));
vi.mock("@/server/actions/vehicles", () => ({
  createRangeReadingAction: vi.fn(),
  deleteRangeReadingAction: vi.fn(),
  restoreRangeReadingAction: vi.fn(),
}));

type Node = ReactElement<Record<string, unknown>>;

function find(node: unknown, type: unknown): Node[] {
  if (Array.isArray(node)) return node.flatMap((child) => find(child, type));
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Node;
  return [
    ...(element.type === type ? [element] : []),
    ...find(element.props.children, type),
  ];
}

function render() {
  hooks.cursor = 0;
  const tree = RangeCompareSheet({
    vehicleId: "v1",
    fillUps: [],
    readings: [],
    initialOdometerKm: null,
    tankMl: null,
    kmPerLiter: null,
    onDone: () => {},
  });
  const [form] = find(tree, "form");
  const [odometer, range] = find(tree, DecimalField);
  return { form, odometer, range };
}

describe("RangeCompareSheet", () => {
  beforeEach(() => {
    hooks.state.length = 0;
    vi.stubGlobal("requestAnimationFrame", () => 0);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the error with the focus after submitting, until typing", async () => {
    expect(render().odometer?.props.quietWhileTyping).toBe(true);

    const submit = render().form?.props.onSubmit as (event: object) => unknown;
    await submit({ preventDefault: () => {} });

    const after = render();
    expect(after.odometer?.props.error).toBe("Informe o odômetro.");
    expect(after.odometer?.props.quietWhileTyping).toBe(false);
    expect(after.range?.props.quietWhileTyping).toBe(false);

    (after.odometer?.props.onValueChange as (value: number) => void)(100);
    expect(render().odometer?.props.quietWhileTyping).toBe(true);
  });
});
