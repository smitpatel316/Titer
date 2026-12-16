// Selected Text (2.0.19 F13, Prism's Change > Selected Text): the dialog
// that formats the text element selected on the canvas — font family,
// size, colour, bold / italic / underline — for that element only. The
// dialog edits a draft and hands the finished style to its parent on
// Done; the parent writes it (one store update, one Undo step).
import * as React from "react";
import { Dialog } from "../../ui/dialog";
import { Button, Field, Input, NumberInput, Select, cn } from "../../ui/controls";
import type { TextStyle } from "../../store/types";
import { TEXT_FONT_FAMILIES, TEXT_SIZE_LIMITS, cleanTextStyle } from "./selected-text";
import { eyeDropperSupported, pickScreenColor } from "../../lib/eyedropper";

export interface SelectedTextDialogProps {
  /** The element's name, as the title shows it ("Graph title", "Panel labels"). */
  label: string;
  /** The element's style now (undefined: the defaults). */
  style: TextStyle | undefined;
  /** "px" on a graph, "pt" on a figure. */
  sizeUnit: "px" | "pt";
  /** False for the legend: Plotly's legend font carries no bold, italic
   *  or underline — the toggles are hidden, with a note saying so. */
  allowEmphasis: boolean;
  onClose: () => void;
  onDone: (style: TextStyle) => void;
}

const FONT_OPTIONS = TEXT_FONT_FAMILIES.map((f) => ({ value: f.family ?? "default", label: f.label }));

const isHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);

export function SelectedTextDialog({ label, style, sizeUnit, allowEmphasis, onClose, onDone }: SelectedTextDialogProps) {
  const [fontFamily, setFontFamily] = React.useState<string | undefined>(style?.fontFamily);
  const [fontSize, setFontSize] = React.useState<number | undefined>(style?.fontSize);
  const [color, setColor] = React.useState<string | undefined>(style?.color);
  const [hex, setHex] = React.useState(style?.color ?? "");
  const [bold, setBold] = React.useState(style?.bold ?? false);
  const [italic, setItalic] = React.useState(style?.italic ?? false);
  const [underline, setUnderline] = React.useState(style?.underline ?? false);

  const done = () => {
    const next: TextStyle = {
      fontFamily,
      fontSize,
      color,
      ...(allowEmphasis ? { bold: bold || undefined, italic: italic || undefined, underline: underline || undefined } : {}),
    };
    onDone(cleanTextStyle(next) ?? {});
    onClose();
  };

  const toggle = (on: boolean, set: (v: boolean) => void, mark: string, label: string, markClass: string) => (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={() => set(!on)}
      className={cn(
        "h-7 w-9 rounded-md text-regular font-bold ring-1 ring-separator",
        markClass,
        on ? "bg-chosen text-primary shadow-sm" : "text-secondary",
      )}
    >
      {mark}
    </button>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      onReturn={done}
      title={`Selected Text — ${label}`}
      description="Formats this text only; the graph's other text keeps its own style."
      footer={
        <Button variant="accent" onClick={done}>
          Apply
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Font">
          <Select
            value={fontFamily ?? "default"}
            options={FONT_OPTIONS}
            onChange={(v) => setFontFamily(v === "default" ? undefined : v)}
          />
        </Field>
        <Field label={`Font size (${sizeUnit})`}>
          <NumberInput
            aria-label={`Font size (${sizeUnit})`}
            value={fontSize ?? null}
            min={TEXT_SIZE_LIMITS.min}
            max={TEXT_SIZE_LIMITS.max}
            step={1}
            placeholder="Default"
            onChange={(v) =>
              setFontSize(v === null ? undefined : Math.max(TEXT_SIZE_LIMITS.min, Math.min(TEXT_SIZE_LIMITS.max, Math.round(v))))
            }
          />
        </Field>
        <Field label="Color">
          <span className="flex items-center gap-2">
            <input
              type="color"
              aria-label="Text color"
              value={color ?? "#000000"}
              onChange={(e) => {
                setColor(e.target.value);
                setHex(e.target.value);
              }}
              className="size-6 cursor-pointer appearance-none rounded-full bg-transparent p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-edge [&::-webkit-color-swatch-wrapper]:p-0"
            />
            <Input
              aria-label="Text color (hex)"
              value={hex}
              placeholder="Default"
              onChange={(e) => {
                setHex(e.target.value);
                if (isHex(e.target.value)) setColor(e.target.value);
              }}
            />
            {eyeDropperSupported() && (
              <Button
                variant="ghost"
                aria-label="Pick color from screen"
                title="Pick a color anywhere on screen"
                onClick={() =>
                  void pickScreenColor().then((c) => {
                    if (c) {
                      setColor(c);
                      setHex(c);
                    }
                  })
                }
              >
                Screen
              </Button>
            )}
            {color && (
              <Button variant="ghost" onClick={() => { setColor(undefined); setHex(""); }}>
                Default
              </Button>
            )}
          </span>
        </Field>
        {allowEmphasis ? (
          <Field label="Emphasis">
            <span className="flex gap-1">
              {toggle(bold, setBold, "B", "Bold", "")}
              {toggle(italic, setItalic, "I", "Italic", "italic")}
              {toggle(underline, setUnderline, "U", "Underline", "underline")}
            </span>
          </Field>
        ) : (
          <p className="text-small text-secondary">The legend takes a font, size and colour; bold, italic and underline don&rsquo;t apply to it.</p>
        )}
      </div>
    </Dialog>
  );
}
