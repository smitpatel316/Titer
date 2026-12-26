// Compact accessible journal target & one-click panel harmonization bar (Roadmap G3-2b).
// Not yet mounted in the figure UI (sweep 175 B1) — tested component only.
import { Button } from "../ui/controls";
import { ALL_JOURNAL_PRESETS, type ExtendedJournalId } from "../lib/journal-presets";

const MM_TO_PT = 72 / 25.4;

export interface FigureHarmonizeBarProps {
  journalId: ExtendedJournalId;
  span?: "single" | "full";
  onSelectJournal: (id: ExtendedJournalId) => void;
  onHarmonize: (info: { journalId: ExtendedJournalId; widthMm: number; widthPt: number }) => void;
}

export function FigureHarmonizeBar({
  journalId,
  span = "full",
  onSelectJournal,
  onHarmonize,
}: FigureHarmonizeBarProps) {
  const preset = ALL_JOURNAL_PRESETS.find((p) => p.id === journalId) ?? ALL_JOURNAL_PRESETS[0]!;
  const widthMm = span === "single" ? preset.singleColumnMm : preset.fullWidthMm;
  const widthPt = Math.round(widthMm * MM_TO_PT * 100) / 100;

  return (
    <div
      role="toolbar"
      aria-label="Journal figure harmonization"
      className="flex flex-wrap items-center gap-2 rounded border border-separator bg-control/40 px-2.5 py-1.5 text-small"
    >
      <label htmlFor="figure-journal-select" className="flex items-center gap-1.5">
        <span className="font-medium">Journal preset:</span>
        <select
          id="figure-journal-select"
          value={preset.id}
          onChange={(e) => onSelectJournal(e.target.value as ExtendedJournalId)}
          className="h-7 rounded border border-separator bg-surface px-2 outline-none focus:ring-2 focus:ring-accent"
        >
          {ALL_JOURNAL_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>

      <span className="text-secondary" aria-label="Target figure width">
        {widthMm} mm ({widthPt.toFixed(2)} pt)
      </span>

      <Button
        size="small"
        variant="accent"
        onClick={() => onHarmonize({ journalId: preset.id, widthMm, widthPt })}
      >
        Harmonize Panels
      </Button>
    </div>
  );
}
