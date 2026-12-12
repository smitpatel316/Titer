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

  const closesOutsideRef = React.useRef(closesOutside);
  closesOutsideRef.current = closesOutside;
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;
  const onReturnRef = React.useRef(onReturn);
  onReturnRef.current = onReturn;

  React.useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!closesOutsideRef.current || e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
        onCloseRef.current?.();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        !onReturnRef.current ||
        !(e.target instanceof Element) ||
        !shouldRunDialogDefault({
          key: e.key,
          defaultPrevented: e.defaultPrevented,
          isComposing: e.isComposing,
          target: e.target,
        })
      ) {
        return;
      }
      e.preventDefault();
      onReturnRef.current();
    };
    dialog.addEventListener("mousedown", onMouseDown);
    dialog.addEventListener("keydown", onKeyDown);
    return () => {
      dialog.removeEventListener("mousedown", onMouseDown);
      dialog.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(e) => {
        e.preventDefault(); // `open` stays the single source of truth
        onClose?.();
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
