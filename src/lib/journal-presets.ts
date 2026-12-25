// Journal export presets (seq 942): the mm column widths and point label
// sizes five publishers ask for, so a graph exports at its final printed
// width in one choice instead of a custom-width calculation. Pure module:
// the graph export's size picker resolves a preset through here, and the
// tests drive it directly. Widths and type sizes are the publishers'
// author-guideline values (checked against secondary summaries of those
// guidelines, 2026-12): Nature 89/183 mm with 5–7 pt text, Science 57 mm
// single column (184 mm full page) at about 7 pt, Cell Press 85/174 mm
// at 6–8 pt, PNAS 87/178 mm at 6 pt minimum, and PLOS, which sets a
// 66.8–190.5 mm range rather than fixed columns (83 mm is the usual
// single-column width in that range) at 8–12 pt. A preset is a starting
// size, not a guarantee: the check in `journalLabelFits` says whether a
// graph's labels stay at or above the journal's minimum at that width.

/** Millimetres in an inch, exact by definition. */
export const MM_PER_INCH = 25.4;
/** Points in an inch (an SVG's unit for points). */
export const PT_PER_INCH = 72;
/** CSS pixels in an inch: the draw size all exporters share. */
export const PX_PER_INCH = 96;

export type JournalId = "nature" | "science" | "cell" | "pnas" | "plos";
export type ExtendedJournalId = JournalId | "jama" | "nejm" | "lancet" | "acs" | "ieee" | "elife";
/** Which width of a journal's page a figure fills. */
export type JournalSpan = "single" | "full";

export interface JournalPreset {
  id: ExtendedJournalId;
  /** The journal's name as the picker shows it. */
  label: string;
  /** Single-column width, in millimetres. */
  singleColumnMm: number;
  /** Full-page (double/multi-column) width, in millimetres. */
  fullWidthMm: number;
  /** The tallest figure the journal takes, in millimetres, where it sets one. */
  maxHeightMm?: number;
  /** Smallest tick-label size the journal asks for at final size, in points. */
  tickLabelPt: number;
  /** Axis-label size to aim for at final size, in points. */
  axisLabelPt: number;
  /** Resolution (DPI) to export a raster figure at for this journal. */
  recommendedDpi: number;
}

export const JOURNAL_PRESETS: JournalPreset[] = [
  {
    id: "nature",
    label: "Nature",
    singleColumnMm: 89,
    fullWidthMm: 183,
    maxHeightMm: 247,
    tickLabelPt: 5,
    axisLabelPt: 7,
    recommendedDpi: 300,
  },
  {
    id: "science",
    label: "Science",
    singleColumnMm: 57,
    fullWidthMm: 184,
    tickLabelPt: 5,
    axisLabelPt: 7,
    recommendedDpi: 300,
  },
  {
    id: "cell",
    label: "Cell",
    singleColumnMm: 85,
    fullWidthMm: 174,
    tickLabelPt: 6,
    axisLabelPt: 8,
    recommendedDpi: 300,
  },
  {
    id: "pnas",
    label: "PNAS",
    singleColumnMm: 87,
    fullWidthMm: 178,
    maxHeightMm: 225,
    tickLabelPt: 6,
    axisLabelPt: 8,
    recommendedDpi: 600,
  },
  {
    id: "plos",
    label: "PLOS",
    singleColumnMm: 83,
    fullWidthMm: 190.5,
    maxHeightMm: 222.3,
    tickLabelPt: 8,
    axisLabelPt: 10,
    recommendedDpi: 300,
  },
];

/** Additional publisher guidelines kept separate so `JOURNAL_PRESETS` keeps
 *  its exact pinned 5-journal order (`tests/plane26/seq942-copy-methods.ts`).
 *
 *  UNVERIFIED (sweep 173 C7): unlike the five above, these widths and
 *  type sizes were not checked against the publishers' author
 *  guidelines when they landed — treat them as approximate starting
 *  sizes, and verify against the journal's current guidelines before
 *  relying on one for submission. */
export const EXTENDED_JOURNAL_PRESETS: JournalPreset[] = [
  {
    id: "jama",
    label: "JAMA",
    singleColumnMm: 86,
    fullWidthMm: 178,
    maxHeightMm: 225,
    tickLabelPt: 7,
    axisLabelPt: 8,
    recommendedDpi: 300,
  },
  {
    id: "nejm",
    label: "NEJM",
    singleColumnMm: 86,
    fullWidthMm: 178,
    maxHeightMm: 230,
    tickLabelPt: 6,
    axisLabelPt: 8,
    recommendedDpi: 300,
  },
  {
    id: "lancet",
    label: "The Lancet",
    singleColumnMm: 75,
    fullWidthMm: 154,
    maxHeightMm: 220,
    tickLabelPt: 6,
    axisLabelPt: 8,
    recommendedDpi: 300,
  },
  {
    id: "acs",
    label: "ACS",
    singleColumnMm: 82.5,
    fullWidthMm: 178,
    maxHeightMm: 240,
    tickLabelPt: 5,
    axisLabelPt: 7,
    recommendedDpi: 600,
  },
  {
    id: "ieee",
    label: "IEEE",
    singleColumnMm: 88.9,
    fullWidthMm: 181.6,
    maxHeightMm: 228.6,
    tickLabelPt: 7,
    axisLabelPt: 8,
    recommendedDpi: 600,
  },
  {
    id: "elife",
    label: "eLife",
    singleColumnMm: 85,
    fullWidthMm: 180,
    maxHeightMm: 230,
    tickLabelPt: 6,
    axisLabelPt: 8,
    recommendedDpi: 300,
  },
];

export const ALL_JOURNAL_PRESETS: JournalPreset[] = [
  ...JOURNAL_PRESETS,
  ...EXTENDED_JOURNAL_PRESETS,
];

/** The preset with this id, or undefined for an unknown one. */
export function journalPresetById(id: string): JournalPreset | undefined {
  return ALL_JOURNAL_PRESETS.find((p) => p.id === id);
}

/** A preset's width in millimetres for a span (single column or full page). */
export function journalWidthMm(preset: JournalPreset, span: JournalSpan): number {
  return span === "full" ? preset.fullWidthMm : preset.singleColumnMm;
}

/** A preset's width in inches: the unit the export size choice resolves to. */
export function journalFinalWidthIn(preset: JournalPreset, span: JournalSpan): number {
  return journalWidthMm(preset, span) / MM_PER_INCH;
}

/** The size-picker value naming one preset width (`journal-nature-single`). */
export function journalSizeValue<T extends ExtendedJournalId>(id: T, span: JournalSpan): `journal-${T}-${JournalSpan}` {
  return `journal-${id}-${span}`;
}

/** The preset and span a size-picker value names, or undefined when the
 *  value is not a journal preset (an ordinary size preset or a custom
 *  width), so callers fall through to their usual resolution. */
export function parseJournalSizeValue(value: string): { preset: JournalPreset; span: JournalSpan } | undefined {
  if (!value.startsWith("journal-")) return undefined;
  const rest = value.slice("journal-".length);
  const sep = rest.lastIndexOf("-");
  if (sep <= 0) return undefined;
  const span = rest.slice(sep + 1);
  if (span !== "single" && span !== "full") return undefined;
  const preset = journalPresetById(rest.slice(0, sep));
  return preset ? { preset, span } : undefined;
}

/** The picker entries for every preset width (single column and full page
 *  for each journal), in [preset order]{@link JOURNAL_PRESETS} order. */
export function journalSizeOptions(): { value: `journal-${JournalId}-${JournalSpan}`; label: string }[] {
  return JOURNAL_PRESETS.flatMap((p) =>
    (["single", "full"] as const).map((span) => ({
      value: journalSizeValue(p.id as JournalId, span),
      label: `${p.label} — ${span === "full" ? "full page" : "single column"} (${journalWidthMm(p, span)} mm)`,
    })),
  );
}

/** The draw size, in 96-DPI px, of a graph of `own` px exported at a
 *  preset width: the preset width in px, the height from the graph's own
 *  aspect ratio — the same math as a custom final width (`drawSizeAtWidth`
 *  in graph-export.ts), so a journal width and a typed width that agree
 *  in inches draw at the same size. */
export function journalDrawSize(
  preset: JournalPreset,
  span: JournalSpan,
  own: { width: number; height: number },
): { width: number; height: number } {
  const width = Math.round(journalFinalWidthIn(preset, span) * PX_PER_INCH);
  const height =
    Number.isFinite(own.width) && own.width > 0 && Number.isFinite(own.height) && own.height > 0
      ? Math.round((width * own.height) / own.width)
      : width;
  return { width, height };
}

/** A point size in px at `dpi`: 7 pt labels are 7·dpi/72 px, so the vector
 *  exporters (which draw at 96 DPI) draw them at 7·96/72 px. */
export function journalLabelPx(pt: number, dpi: number = PX_PER_INCH): number {
  // Nominal conversion at the given DPI (96 by default): a label's
  // printed size on a composed figure also depends on the panel's
  // geometry — see harmonizeFigurePanels / the compliance audit.
  if (!Number.isFinite(pt) || pt <= 0 || !Number.isFinite(dpi) || dpi <= 0) return NaN;
  return (pt * dpi) / PT_PER_INCH;
}

/** The printed size, in points, of a label drawn `labelPx` px (at 96 DPI)
 *  on a graph `ownWidthPx` px wide and exported `finalWidthIn` inches
 *  wide: the export scales the drawing by finalWidthIn·96/ownWidthPx, and
 *  a px at the draw size is 72/96 pt at final size. Pure, so the checks
 *  pin the arithmetic the picker hint relies on. */
export function journalEffectiveLabelPt(labelPx: number, ownWidthPx: number, finalWidthIn: number): number {
  if (
    !Number.isFinite(labelPx) ||
    labelPx <= 0 ||
    !Number.isFinite(ownWidthPx) ||
    ownWidthPx <= 0 ||
    !Number.isFinite(finalWidthIn) ||
    finalWidthIn <= 0
  ) {
    return NaN;
  }
  return (labelPx * finalWidthIn * PT_PER_INCH) / ownWidthPx;
}

/** Whether a label drawn `labelPx` px on a graph `ownWidthPx` px wide
 *  still prints at or above the preset's tick-label minimum when the
 *  graph is exported at the preset's width for `span`. */
export function journalLabelFits(
  preset: JournalPreset,
  span: JournalSpan,
  labelPx: number,
  ownWidthPx: number,
): boolean {
  return journalEffectiveLabelPt(labelPx, ownWidthPx, journalFinalWidthIn(preset, span)) >= preset.tickLabelPt;
}
