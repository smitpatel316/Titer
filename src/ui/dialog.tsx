// Modal dialog on the native <dialog> element: focus trapping, Esc and the
// backdrop come from the browser engine. A dialog that can be dismissed has a
// dismiss button, before its other buttons, as on macOS — "Cancel" unless
// `dismissLabel` says otherwise (an informational notice dismisses with "OK").
import * as React from "react";
import { Button } from "./controls";

interface DialogProps {
  open: boolean;
  /** Omit to make the dialog impossible to dismiss (e.g. while a task runs). */
  onClose?: () => void;
  /** Label of the dismiss button; "Cancel" by default. */
  dismissLabel?: string;
  /** Its default button's action, which Return presses too, as on macOS. */
  onReturn?: () => void;
  title: string;
  size?: "default" | "wide";
  description?: React.ReactNode;
  footer?: React.ReactNode;
  /** A button on the left, away from the others, as macOS puts Delete. */
  start?: React.ReactNode;
  /** A press outside it cancels it too: a choice holding no work (a list to pick from). */
  closesOutside?: boolean;
  children?: React.ReactNode;
}

/** Let the focused control handle its own Enter key before a dialog action. */
export function shouldRunDialogDefault(event: {
  key: string;
  defaultPrevented: boolean;
  isComposing: boolean;
  target: Element;
}): boolean {
  return event.key === "Enter" &&
    !event.defaultPrevented &&
    !event.isComposing &&
    !event.target.closest(
      'button, select, textarea, summary, a[href], [role="button"], [role="link"], [contenteditable]:not([contenteditable="false"]), input[type="checkbox"], input[type="radio"], input[type="range"], input[type="color"], input[type="file"]',
    );
}

// The last control focused or clicked: the invoker a dialog must
// return focus to. Tracked module-wide because many dialogs mount
// already open (their owner renders null while closed), so by the time
// a Dialog instance exists the invoker's focusin has already happened —
// and an autofocused field inside may hold focus before showModal.
// Clicks count too: WebKit does not focus buttons on mousedown, and a
// programmatic click() never focuses, so a mouse-opened dialog's
// invoker is invisible to focusin alone (restore would land on
// whatever was focused before it instead).
let lastOutsideFocus: Element | null = null;
let lastFocus: Element | null = null;
let trackerInstalled = false;
/** Inside a dialog for tracker purposes: a native <dialog>, or a
 * hand-rolled sheet panel (role="dialog" div). Sheet focus/clicks must
 * not overwrite the last outside control — the sheet is not outside. */
function insideDialog(el: Element): Element | null {
  return el.closest("dialog") ?? el.closest('[role="dialog"]');
}
function installFocusTracker() {
  if (trackerInstalled || typeof document === "undefined") return;
  trackerInstalled = true;
  document.addEventListener(
    "focusin",
    (e) => {
      const t = e.target;
      if (!(t instanceof Element)) return;
      lastFocus = t;
      if (!insideDialog(t)) lastOutsideFocus = t;
    },
    true,
  );
  document.addEventListener(
    "click",
    (e) => {
      const t = e.target;
      if (!(t instanceof Element)) return;
      const control = t.closest("button, a[href], input, select, textarea, summary, [tabindex]");
      if (!control) return;
      // A real click lands on the topmost element at its point; a
      // programmatic click on a control covered by an open sheet (or
      // inert behind a modal) is not an invocation the user made.
      const r = control.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (top && top !== control && !control.contains(top)) return;
      lastFocus = control;
      if (!insideDialog(control)) lastOutsideFocus = control;
    },
    true,
  );
}

/** Whether a tracked control can still take focus: connected, not
 * disabled (focusing a disabled control is a no-op in every engine),
 * and not inside a closed native dialog (a closed dialog's contents
 * are not rendered, so focusing one silently lands on <body>). The
 * invoker of a sheet opened from a dialog that has since closed, or
 * disabled while the sheet was open, is exactly this. */
export function isLiveFocusCandidate(el: Element | null): boolean {
  if (!el || !el.isConnected) return false;
  if (el.matches(":disabled")) return false;
  // Sweep 134: hidden/inert/aria-hidden subtrees take no focus either —
  // focusing one silently lands on <body>, same as a closed dialog.
  if (el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
  const dialog = el.closest("dialog");
  return !dialog || (dialog as HTMLDialogElement).open;
}

/** The first live candidate, or null. */
export function firstLiveFocusTarget(
  candidates: readonly (Element | null)[],
  isLive: (el: Element) => boolean,
): Element | null {
  for (const candidate of candidates) {
    if (candidate && isLive(candidate)) return candidate;
  }
  return null;
}

/** Where a hand-rolled sheet returns focus on close: the last focused
 * or clicked control (see the tracker above), skipping candidates no
 * longer able to take focus. Read before the sheet focuses its panel. */
export function returnFocusTarget(): Element | null {
  return firstLiveFocusTarget([lastFocus, lastOutsideFocus], isLiveFocusCandidate);
}

/** The first still-connected candidate, or null. A chained dialog opens
 * in the same click that closes its predecessor (RemotePicker footer →
 * Connected Storage; Converter → Regenerate): the tracked invoker is
 * that predecessor's button, unmounted by the close, so handing it to
 * the native restore would drop focus to <body> behind the app. */
export function firstConnected(
  candidates: readonly (Element | null)[],
  connected: (el: Element) => boolean,
): Element | null {
  for (const candidate of candidates) {
    if (candidate && connected(candidate)) return candidate;
  }
  return null;
}
// Installed at import: a dialog that mounts already open must already
// know where focus came from.
installFocusTracker();

export function Dialog({
  open,
  onClose,
  dismissLabel,
  onReturn,
  title,
  size = "default",
  description,
  footer,
  start,
  closesOutside,
  children,
}: DialogProps) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const invokerRef = React.useRef<Element | null>(null);
  // Mirrors dialog.open: at unmount cleanup ref.current is already
  // detached, so the cleanup cannot ask the element itself.
  const isOpenRef = React.useRef(false);
  const titleId = React.useId();
  const descriptionId = React.useId();

  React.useLayoutEffect(() => {
    const dialog = ref.current!;
    if (open && !dialog.open) {
      // Last focused/clicked control, unless an autofocused field inside
      // this dialog already took it — then the last outside control.
      // A disconnected candidate (a chained predecessor's unmounted
      // button) is skipped for the next one: focus must land somewhere
      // still in the document when this dialog closes.
      invokerRef.current = firstConnected(
        [lastFocus && !dialog.contains(lastFocus) ? lastFocus : null, lastOutsideFocus],
        (el) => isLiveFocusCandidate(el),
      );
      dialog.showModal();
      isOpenRef.current = true;
    }
    if (open && dialog.open && !isOpenRef.current) {
      // StrictMode replay: cleanup cleared the refs while the native
      // dialog stayed open. Recapture the invoker — the tracker still
      // holds the last outside control — so unmount restores focus.
      invokerRef.current = firstConnected([lastOutsideFocus], (el) => isLiveFocusCandidate(el));
      isOpenRef.current = true;
    }
    if (!open && dialog.open) {
      dialog.close(); // restores focus to the invoker natively
      isOpenRef.current = false;
      // Sweep 134: the controlled close had no fallback — when the
      // invoker was disabled/hidden/unmounted while open, native
      // restore dropped focus to <body> (the unmount path already
      // fell back). Land on the first live candidate instead.
      const active = document.activeElement;
      if (!active || active === document.body || !isLiveFocusCandidate(active)) {
        const target = firstConnected([invokerRef.current, lastOutsideFocus], (el) => isLiveFocusCandidate(el));
        // Defer past the layer-tree commit: focusing synchronously in
        // the close span is the seq-750 crash shape (WebKit
        // didCommitLayerTree SIGSEGV, reproduced 3/3 GUI gate runs
        // on staging/2.7.1 vs 102/102 on v2.7.0).
        if (target instanceof HTMLElement) {
          requestAnimationFrame(() => {
            if (isLiveFocusCandidate(target)) target.focus();
          });
        }
      }
    }
  }, [open]);

  // A dialog unmounted while still open (its owner renders null on
  // close, as RenameDialog does) never gets dialog.close(): the element
  // leaves the DOM modal-open and focus falls to <body>. Restore here.
  React.useEffect(
    () => () => {
      // Fall back past a disconnected or disabled invoker (unmounted
      // or disabled while this dialog stayed open) to the last
      // outside control, so focus never drops to <body>.
      const target = firstConnected([invokerRef.current, lastOutsideFocus], (el) => isLiveFocusCandidate(el));
      if (isOpenRef.current && target instanceof HTMLElement) target.focus();
      invokerRef.current = null;
      isOpenRef.current = false;
    },
    [],
  );

  // The mouse/key handlers below are React synthetic props, deliberately
  // not native listeners on the element: a native bubble-phase listener
  // fires before React's root-delegated synthetic handlers on descendants,
  // so a descendant could not stopPropagation (Saved Layouts' rename field
  // stopping Return from saving a new layout) or preventDefault its way
  // out of the dialog default. Synthetic handlers run descendant-first.
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- native modal <dialog>: backdrop press + Return default, see above
    <dialog
      ref={ref}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(e) => {
        e.preventDefault(); // `open` stays the single source of truth
        onClose?.();
      }}
      // A press on the backdrop reaches the dialog itself, outside its box.
      onMouseDown={(e) => {
        if (!closesOutside || e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose?.();
      }}
      onKeyDown={(e) => {
        if (!onReturn || !(e.target instanceof Element) || !shouldRunDialogDefault({
          key: e.key,
          defaultPrevented: e.defaultPrevented,
          isComposing: e.nativeEvent.isComposing,
          target: e.target,
        })) return;
        e.preventDefault();
        onReturn();
      }}
      className={`m-auto max-h-[calc(100dvh_-_2rem)] overflow-y-auto rounded-xl bg-surface p-5 text-primary max-w-[calc(100%_-_2rem)] shadow-2xl ring-1 ring-separator ${size === "wide" ? "w-[680px]" : "w-[460px]"}`}
    >
      {open && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id={titleId} className="text-large-strong">{title}</h2>
            {description && <p id={descriptionId} className="text-regular text-secondary">{description}</p>}
          </div>
          {children}
          {(onClose || footer) && (
            <div className="flex flex-wrap justify-end gap-2">
              {start && <div className="mr-auto">{start}</div>}
              {onClose && <Button onClick={onClose}>{dismissLabel ?? "Cancel"}</Button>}
              {footer}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
