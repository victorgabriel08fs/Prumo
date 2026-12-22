import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useToastAboveSheet } from "./use-toast-above-sheet";

// No DOM here: the effect runs when the hook is called and the footer, the
// frame and the ResizeObserver are stubs.
const hooks = vi.hoisted(() => ({
  cleanup: undefined as undefined | (() => void),
}));
vi.mock("react", () => ({
  useEffect: (effect: () => undefined | (() => void)) => {
    hooks.cleanup = effect();
  },
}));

describe("useToastAboveSheet", () => {
  const offsets: string[] = [];
  let footer: { offsetHeight: number };
  let resize: () => void;
  let observed: unknown;

  beforeEach(() => {
    offsets.length = 0;
    footer = { offsetHeight: 80 };
    vi.stubGlobal("document", {
      documentElement: {
        style: {
          setProperty: (_: string, value: string) => offsets.push(value),
          removeProperty: vi.fn(),
        },
      },
      querySelector: () => footer,
    });
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => {
      run();
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resize = callback;
        }
        observe(element: unknown) {
          observed = element;
        }
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("follows the footer the sheet rebuilds, never the zero of the old one", () => {
    useToastAboveSheet(true, "expense");
    expect(offsets.at(-1)).toBe("calc(80px + 0.75rem)");

    // The footer left behind reports a last size of zero.
    const old = footer;
    footer = { offsetHeight: 132 };
    old.offsetHeight = 0;
    resize();

    expect(offsets.at(-1)).toBe("calc(132px + 0.75rem)");
    expect(offsets).not.toContain("calc(0px + 0.75rem)");
    expect(observed).toBe(footer);
  });
});
