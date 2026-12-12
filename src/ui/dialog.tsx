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
    !event.target.closest("button, select, textarea, summary, a[href], [contenteditable]");
}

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
  const titleId = React.useId();
  const descriptionId = React.useId();

  React.useLayoutEffect(() => {
    const dialog = ref.current!;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // The mouse/key handlers below are React synthetic props, deliberately
  // not native listeners on the element: a native bubble-phase listener
  // fires before React's root-delegated synthetic handlers on descendants,
  // so a descendant could not stopPropagation (Saved Layouts' rename field
  // stopping Return from saving a new layout) or preventDefault its way
  // out of the dialog default. Synthetic handlers run descendant-first.
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-static-element-interactions -- native modal <dialog>: backdrop press + Return default, see above
    <dialog
      ref={ref}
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
