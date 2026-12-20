"use client";

import { X } from "lucide-react";
import {
  animate,
  m,
  type PanInfo,
  useDragControls,
  useMotionValue,
} from "motion/react";
import { Dialog } from "radix-ui";
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";
import { IconButton } from "./icon-button";
import {
  ScrollShadow,
  ScrollShadowOverlay,
  useScrollEdges,
} from "./scroll-shadow";
import { titleFit } from "./title-fit";
import { useBackToClose } from "./use-back-to-close";
import { useKeyboardInset } from "./use-keyboard-inset";
import { keyboardInset } from "./viewport-inset";

/**
 * Sheet (doc 02 §4.4, §5.14) on a Radix Dialog: a bottom sheet on phones
 * (28px top radius, drag handle, at most 92dvh, inner scroll, footer above the
 * safe area) and a centred 560px dialog from `md` up. Radix traps focus and
 * closes on Esc or a tap on the scrim; the focus goes back to what opened the
 * sheet, a SheetTrigger or not. On phones the sheet also closes when dragged
 * down by the handle/header, and the back button closes it instead of
 * leaving the page. On iOS, which lays the keyboard over the page, the sheet
 * follows `visualViewport` (`useKeyboardInset`: `--sheet-kb`, `--sheet-vvh`,
 * `data-keyboard`, only while a keyboard shows); a focused field keeps 24px
 * above the footer or keyboard (scroll padding).
 */

type SheetContextValue = {
  setOpen: (open: boolean) => void;
  /** onCloseAutoFocus for the content: the focus back to the opener. */
  returnFocus: (event: Event) => void;
  /**
   * onPointerDownOutside for the content: ignores a tap that started before
   * the sheet (re)opened.
   */
  keepIfReopened: (event: PointerDownOutsideEvent) => void;
};

type PointerDownOutsideEvent = CustomEvent<{ originalEvent: PointerEvent }>;

const SheetContext = createContext<SheetContextValue | null>(null);

type SheetProps = Omit<
  ComponentProps<typeof Dialog.Root>,
  "open" | "defaultOpen" | "onOpenChange"
> & {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function Sheet({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  children,
  ...props
}: SheetProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : uncontrolledOpen;

  const setOpen = useCallback(
    (next: boolean) => {
      if (!controlled) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [controlled, onOpenChange],
  );
  // What had the focus when the sheet opened gets it back on close. Radix
  // only knows its own trigger, and many sheets open from a row, a menu or a
  // shortcut. Read in a layout effect: the sheet moves the focus in later.
  const opener = useRef<HTMLElement | null>(null);
  const isOpen = useRef(open);
  const openedAt = useRef(Number.NEGATIVE_INFINITY);
  useLayoutEffect(() => {
    isOpen.current = open;
    if (!open) return;
    openedAt.current = performance.now();
    const active = document.activeElement;
    opener.current =
      active instanceof HTMLElement && active !== document.body ? active : null;
  }, [open]);
  const returnFocus = useCallback((event: Event) => {
    // Still open: another step of the sheet replaced its content, and that
    // step takes the focus itself.
    if (isOpen.current) {
      event.preventDefault();
      return;
    }
    const target = opener.current;
    if (!target?.isConnected) return; // Radix: its trigger, if there is one.
    event.preventDefault();
    target.focus({ preventScroll: true });
  }, []);
  // A tap on the next row while this sheet still slides out lands outside it
  // (the scrim fades out first), and Radix acts on it only at the click that
  // follows. By then the row has opened this same sheet again, and that late
  // "tap outside" would close it at once. So a tap outside counts only when
  // it started while the sheet was open.
  const keepIfReopened = useCallback((event: PointerDownOutsideEvent) => {
    // A toast's action (Desfazer) sits outside the sheet but belongs to it.
    const target = event.detail.originalEvent.target;
    if (target instanceof Element && target.closest("[data-sonner-toaster]")) {
      event.preventDefault();
      return;
    }
    if (
      !isOpen.current ||
      event.detail.originalEvent.timeStamp < openedAt.current
    ) {
      event.preventDefault();
    }
  }, []);
  const context = useMemo(
    () => ({ setOpen, returnFocus, keepIfReopened }),
    [setOpen, returnFocus, keepIfReopened],
  );
  useBackToClose(open, () => setOpen(false));

  return (
    <SheetContext value={context}>
      <Dialog.Root open={open} onOpenChange={setOpen} {...props}>
        {children}
      </Dialog.Root>
    </SheetContext>
  );
}

export function SheetTrigger(props: ComponentProps<typeof Dialog.Trigger>) {
  return <Dialog.Trigger data-slot="sheet-trigger" {...props} />;
}

export function SheetClose(props: ComponentProps<typeof Dialog.Close>) {
  return <Dialog.Close data-slot="sheet-close" {...props} />;
}

type SheetContentProps = Omit<
  ComponentProps<typeof Dialog.Content>,
  "title" | "children"
> & {
  /** Sheet title (title-2), also its accessible name. */
  title: ReactNode;
  /** Optional line under the title, linked with aria-describedby. */
  description?: ReactNode;
  children?: ReactNode;
  /** Sticky actions at the bottom (e.g. a full-width lg primary Button). */
  footer?: ReactNode;
  /** Classes for the scrolling body. */
  bodyClassName?: string;
  /**
   * Another step of a sheet that is already open (a confirmation, the link
   * that was just made): it replaces the previous step without sliding or
   * fading in again.
   */
  swap?: boolean;
  /**
   * The sheet fills the screen (its `className` sets the height) and body and
   * footer scroll together: the footer stays at the bottom while the sheet is
   * tall enough (32rem) and, with large text, goes along with the content so
   * it never hides it. The panel becomes a `sheet` container, measured by its
   * height (`@max-[32rem]/sheet`); only meaningful with a definite height.
   */
  fullHeight?: boolean;
  /**
   * Block after the header (with `fullHeight`): it does not scroll with the
   * body while `pinTop` is true, so what it holds (type and amount) stays in
   * view. Classes in `topClassName`; `topRef` receives the element.
   */
  top?: ReactNode;
  topClassName?: string;
  topRef?: Ref<HTMLDivElement>;
  /**
   * With `top`: true (default) pins it, body and footer scroll below it. False:
   * the whole panel scrolls (top, body, footer), the footer sticky only while
   * the sheet is 32rem tall, as with `flowFooter`.
   */
  pinTop?: boolean;
  /**
   * With `fullHeight` and a panel that scrolls as a whole (`pinTop` false, or
   * a short panel): the footer stays stuck at the bottom instead of going
   * along with the content, unless it would cover the element marked
   * `data-sheet-keep` (e.g. the amount) when the sheet opens: then it scrolls
   * along again, so what matters first is never hidden under it.
   */
  stickyFooter?: boolean;
  /**
   * For a sheet as tall as its content: the footer stays at the bottom only
   * while the sheet can be 32rem tall. With large text (rem grows) or a short
   * screen the whole sheet, header and footer included, scrolls as one, so the
   * buttons never take the screen.
   */
  flowFooter?: boolean;
  /**
   * On opening, the focus goes to the title (not the first control): for a
   * step that replaces another inside an open sheet, where the title says what
   * changed.
   */
  focusTitle?: boolean;
  /**
   * Soft shadows on the edges of what scrolls (the body, or the whole panel),
   * only where there is more to see. False for a sheet that manages its own.
   */
  scrollShadow?: boolean;
  /**
   * Tighter header and footer on a phone (about 30 px back), for a sheet that
   * must fit a 640 px screen without scrolling. Dialogs keep their padding.
   */
  dense?: boolean;
};

/** Phone sheets follow the finger; from md up they are dialogs. */
export const DIALOG_QUERY = "(min-width: 48rem)";
/** Close when dragged past 25% of the height or flicked faster than 500px/s. */
const DISMISS_RATIO = 0.25;
const DISMISS_VELOCITY = 500;
const SHEET_SPRING = { type: "spring", stiffness: 420, damping: 40 } as const;

/**
 * True while the sheet (at most 92dvh) is under 32rem tall: the same measure
 * as `@max-[32rem]/sheet`, in rem of the page's own font size (a media query
 * would use the browser's default size, not the one text is zoomed to).
 */
function useShortScreen(enabled: boolean): boolean {
  const [short, setShort] = useState(false);
  useLayoutEffect(() => {
    if (!enabled) return;
    const measure = () => {
      const rem = Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      const vv = window.visualViewport;
      // With the iOS keyboard up the sheet is at most 92% of what shows.
      const covered =
        vv &&
        keyboardInset({
          layoutHeight: document.documentElement.clientHeight,
          viewportHeight: vv.height,
          offsetTop: vv.offsetTop,
          scale: vv.scale,
        }) > 0;
      const height = vv && covered ? vv.height : window.innerHeight;
      setShort(height * 0.92 < 32 * rem);
    };
    measure();
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [enabled]);
  return short;
}

/**
 * Whether a footer stuck at the bottom would cover the `data-sheet-keep`
 * element with the sheet scrolled to the top.
 */
function coversKept(contentEl: HTMLElement, footerEl: HTMLElement): boolean {
  const kept = contentEl.querySelector<HTMLElement>("[data-sheet-keep]");
  if (!kept) return false;
  let scroller: HTMLElement | null = kept.parentElement;
  while (scroller && scroller !== contentEl.parentElement) {
    const { overflowY } = getComputedStyle(scroller);
    if (overflowY === "auto" || overflowY === "scroll") break;
    scroller = scroller.parentElement;
  }
  if (!scroller) return false;
  const box = scroller.getBoundingClientRect();
  const keptBottom =
    kept.getBoundingClientRect().bottom - box.top + scroller.scrollTop;
  return keptBottom > scroller.clientHeight - footerEl.offsetHeight;
}

export function SheetContent({
  title,
  description,
  children,
  footer,
  className,
  bodyClassName,
  swap = false,
  fullHeight = false,
  top,
  topClassName,
  topRef,
  pinTop = true,
  stickyFooter = false,
  flowFooter = false,
  focusTitle = false,
  scrollShadow = true,
  dense = false,
  onOpenAutoFocus,
  onCloseAutoFocus,
  onPointerDownOutside,
  ...props
}: SheetContentProps) {
  const sheet = use(SheetContext);
  const together = fullHeight || flowFooter;
  // Short (large text): the whole sheet scrolls, header and footer included.
  const short = useShortScreen(flowFooter);
  const hasTop = fullHeight && top !== undefined;
  // The whole panel scrolls: a short sheet, or a `top` that is not pinned.
  const flow = short || (hasTop && !pinTop);
  const pinned = hasTop && pinTop;
  const [contentEl, setContentEl] = useState<HTMLElement | null>(null);
  useKeyboardInset(contentEl);
  const fit = typeof title === "string" ? titleFit(title, "title-2") : null;
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelEl, setPanelEl] = useState<HTMLDivElement | null>(null);
  const panelEdges = useScrollEdges(flow && scrollShadow ? panelEl : null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const dragControls = useDragControls();
  const y = useMotionValue(0);

  // Pinned again: an overflow-hidden panel does not scroll back by itself.
  useEffect(() => {
    if (pinned && panelRef.current) panelRef.current.scrollTop = 0;
  }, [pinned]);

  // The region (and with it the footer element) is rebuilt when this changes.
  const regionMode = together ? (flow ? "flow" : "scroll") : "body";
  // Height of the sticky footer, for the 24px a focused field keeps above it.
  const hasFooter = footer !== undefined && footer !== null;
  // A full-height panel under 32rem (in the page's rem: large text counts)
  // scrolls its footer along instead of keeping it stuck over the content.
  const [shortPanel, setShortPanel] = useState(false);
  const [footerTooTall, setFooterTooTall] = useState(false);
  const scrollsFooter =
    !pinned && shortPanel && !(stickyFooter && !footerTooTall);
  // biome-ignore lint/correctness/useExhaustiveDependencies: regionMode rebuilds the footer element, so the observer must be re-attached
  useLayoutEffect(() => {
    if (!contentEl || !hasFooter) return;
    const footerEl = contentEl.querySelector<HTMLElement>(
      '[data-slot="sheet-footer"]',
    );
    if (!footerEl) return;
    const update = () => {
      const rem = Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      const panelHeight = panelRef.current?.clientHeight ?? 0;
      setShortPanel(panelHeight < 32 * rem);
      setFooterTooTall(coversKept(contentEl, footerEl));
      contentEl.style.setProperty(
        "--sheet-footer-h",
        `${footerEl.offsetHeight}px`,
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(footerEl);
    if (panelRef.current) observer.observe(panelRef.current);
    const kept = contentEl.querySelector<HTMLElement>("[data-sheet-keep]");
    if (kept) observer.observe(kept);
    return () => {
      observer.disconnect();
      contentEl.style.removeProperty("--sheet-footer-h");
    };
  }, [contentEl, hasFooter, regionMode]);

  // A footer stuck over the content: the bottom shadow sits above it.
  const footerStuck =
    hasFooter && together && !(fullHeight ? scrollsFooter : flow);
  const endInset = footerStuck ? "var(--sheet-footer-h,0px)" : undefined;

  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || window.matchMedia(DIALOG_QUERY).matches) return;
    if (flow) return; // the finger scrolls the sheet
    const target = event.target as HTMLElement;
    if (target.closest("button, a, input, select, textarea")) return;
    dragControls.start(event);
  }

  function endDrag(_event: unknown, info: PanInfo) {
    const height = panelRef.current?.offsetHeight ?? 0;
    const farEnough = info.offset.y > height * DISMISS_RATIO;
    const fastEnough = info.velocity.y > DISMISS_VELOCITY;
    if (sheet && (farEnough || fastEnough)) {
      // The panel stays where the finger left it; the close animation of the
      // outer element carries it down from there.
      sheet.setOpen(false);
      return;
    }
    animate(y, 0, SHEET_SPRING);
  }

  return (
    <Dialog.Portal>
      <Dialog.Overlay
        data-slot="sheet-overlay"
        data-swap={swap || undefined}
        className="fixed inset-0 z-50 bg-scrim"
      />
      <Dialog.Content
        ref={setContentEl}
        data-slot="sheet-content"
        data-swap={swap || undefined}
        onOpenAutoFocus={(event) => {
          onOpenAutoFocus?.(event);
          if (focusTitle && titleRef.current) {
            event.preventDefault();
            titleRef.current.focus({ preventScroll: true });
          }
        }}
        onCloseAutoFocus={onCloseAutoFocus ?? sheet?.returnFocus}
        onPointerDownOutside={(event) => {
          sheet?.keepIfReopened(event);
          onPointerDownOutside?.(event);
        }}
        {...(description ? {} : { "aria-describedby": undefined })}
        className={cn(
          "group/sheet-content fixed inset-x-0 bottom-0 z-50 flex max-h-[calc(var(--sheet-vvh,100dvh)*0.92)] flex-col outline-none data-[state=closed]:pointer-events-none max-md:bottom-(--sheet-kb,0px)",
          "md:inset-0 md:m-auto md:h-fit md:max-h-[min(85dvh,48rem)] md:w-[calc(100%-2rem)] md:max-w-140",
          className,
        )}
        {...props}
      >
        <div className="relative flex min-h-0 flex-1 flex-col">
          <m.div
            ref={(element) => {
              panelRef.current = element;
              setPanelEl(element);
            }}
            data-slot="sheet-panel"
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0 }}
            dragElastic={0}
            dragMomentum={false}
            onDragEnd={endDrag}
            style={{ y }}
            className={cn(
              "flex min-h-0 flex-1 flex-col rounded-t-sheet bg-surface text-fg shadow-sheet md:rounded-card md:shadow-dialog",
              fullHeight &&
                "max-md:[container-name:sheet] max-md:[container-type:size]",
              flow &&
                "scroll-pt-6 scroll-pb-[calc(var(--sheet-footer-h,0px)+1.5rem)] overflow-y-auto overscroll-contain [overflow-anchor:none]",
            )}
          >
            {/* Drag-to-close is a pointer shortcut; the close button and Esc do the same. */}
            <div
              data-slot="sheet-header"
              onPointerDown={startDrag}
              className={cn(
                "shrink-0 select-none md:touch-auto",
                flow ? "touch-auto" : "touch-none",
              )}
            >
              <div
                aria-hidden="true"
                className="mx-auto mt-2 h-1 w-9 rounded-full bg-border-strong/50 md:hidden"
              />
              <div
                className={cn(
                  "flex items-start gap-2 pr-2 pl-5 md:pt-4 md:pb-2",
                  dense ? "pt-0.5 pb-0" : "pt-3 pb-2",
                )}
              >
                <div className="@container min-w-0 flex-1 pt-2">
                  <Dialog.Title
                    ref={titleRef}
                    tabIndex={focusTitle ? -1 : undefined}
                    className={cn(
                      "text-title-2 text-fg",
                      focusTitle && "outline-none",
                      fit?.className,
                    )}
                    style={fit?.style}
                  >
                    {title}
                  </Dialog.Title>
                  {description ? (
                    <Dialog.Description className="mt-1 text-callout [overflow-wrap:anywhere] text-fg-2">
                      {description}
                    </Dialog.Description>
                  ) : null}
                </div>
                <Dialog.Close asChild>
                  <IconButton label="Fechar">
                    <X />
                  </IconButton>
                </Dialog.Close>
              </div>
            </div>
            {hasTop ? (
              <div
                ref={topRef}
                data-slot="sheet-top"
                className={cn("shrink-0 px-5 pt-2", topClassName)}
              >
                {top}
              </div>
            ) : null}
            <ScrollRegion
              mode={regionMode}
              shadow={scrollShadow}
              endInset={endInset}
              bodyClassName={cn(
                "@container px-5 pt-2",
                together ? "flex-1" : "min-h-0 flex-1",
                footer
                  ? "pb-4"
                  : "pb-[max(1.5rem,env(safe-area-inset-bottom))]",
                bodyClassName,
              )}
              body={children}
            >
              {footer ? (
                <div
                  data-slot="sheet-footer"
                  className={cn(
                    "flex flex-col gap-2 border-t border-border px-5 group-data-[keyboard]/sheet-content:pb-4 md:rounded-b-card md:pb-5",
                    dense
                      ? "pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
                      : "pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]",
                    together
                      ? cn(
                          "sticky bottom-0 mt-auto bg-surface",
                          fullHeight
                            ? scrollsFooter && "static"
                            : flow && "static",
                        )
                      : "shrink-0",
                  )}
                >
                  {footer}
                </div>
              ) : null}
            </ScrollRegion>
          </m.div>
          {flow && scrollShadow ? (
            <ScrollShadowOverlay edges={panelEdges} endInset={endInset} />
          ) : null}
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  );
}

/**
 * Body (and footer) of a sheet. `body`: the body scrolls on its own; `scroll`:
 * body and footer scroll together inside this region; `flow`: the whole panel
 * scrolls, so this is only a wrapper. The shadows sit on the scrolling edges.
 */
function ScrollRegion({
  mode,
  shadow,
  endInset,
  bodyClassName,
  body,
  children,
}: {
  mode: "body" | "scroll" | "flow";
  shadow: boolean;
  endInset?: string;
  bodyClassName: string;
  body: ReactNode;
  children?: ReactNode;
}) {
  if (mode === "body") {
    return (
      <>
        <ScrollShadow
          shadow={shadow}
          data-slot="sheet-body"
          tabIndex={0}
          frameClassName="flex-1"
          className={bodyClassName}
        >
          {body}
        </ScrollShadow>
        {children}
      </>
    );
  }
  const bodyEl = (
    <div data-slot="sheet-body" className={bodyClassName}>
      {body}
    </div>
  );
  if (mode === "flow") {
    return (
      <div className="contents">
        {bodyEl}
        {children}
      </div>
    );
  }
  return (
    <ScrollShadow
      shadow={shadow}
      data-slot="sheet-scroll"
      tabIndex={0}
      frameClassName="flex-1"
      className="flex scroll-pt-6 scroll-pb-[calc(var(--sheet-footer-h,0px)+1.5rem)] flex-col"
      endInset={endInset}
    >
      {bodyEl}
      {children}
    </ScrollShadow>
  );
}
