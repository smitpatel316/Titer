// Western Densitometry Dialog (Roadmap D4-65).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDensitometry, parseLaneText, parseStrictFinite } from "../lib/western-densitometry-calc";

function Field({ label, testId, value, onChange }: {
  label: string; testId: string; value: string; onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-secondary">
      <span>{label}</span>
      <input data-testid={testId} value={value} onChange={(e) => onChange(e.target.value)}
        className="rounded border border-separator bg-control px-2 py-1 text-primary" />
    </label>
  );
}

const DEFAULT_LANES = ["Ctrl 1, 1200, 1000, control", "Ctrl 2, 1100, 950, control", "Treat A, 2400, 1050", "Treat B, 600, 980"].join("\n");

export function WesternDensitometryDialog({ open, onClose, onCreateTable }: {
  open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_LANES);
  const [bg, setBg] = useState("100");
  const result = useMemo(() => {
    const background = parseStrictFinite(bg);
    if (background === null) return { ok: false as const, error: "Background must be a finite number." };
    const parsed = parseLaneText(text);
    if (!parsed.ok) return parsed;
    return computeDensitometry({ lanes: parsed.lanes, background });
  }, [text, bg]);
  return (
    <Dialog open={open} onClose={onClose} title="Western Densitometry & Loading Normalization" size="wide" dismissLabel="Close"
      footer={onCreateTable && result.ok ? (
        <Button variant="accent" data-testid="dens-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>
      ) : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="grid grid-cols-3 gap-2">
          <label className="col-span-2 flex flex-col gap-1 text-secondary">
            <span>Lanes (name, target, loading[, control] per line)</span>
            <textarea data-testid="dens-lanes-input" rows={5} value={text} onChange={(e) => setText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" />
          </label>
          <Field label="Background" testId="dens-bg" value={bg} onChange={setBg} />
        </div>
        {!result.ok ? (
          <div role="alert" data-testid="dens-error" className="rounded bg-control p-2 text-support-red">{result.error}</div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {result.lanes.map((lane) => (
              <div key={lane.name} className="rounded bg-control p-2">
                <div className="text-secondary">{lane.name}{lane.control ? " (control)" : ""}</div>
                <div data-testid={`dens-fold-${lane.name.replace(/\s+/g, "-").toLowerCase()}`} className="text-regular-strong text-primary">{lane.foldChange.toFixed(2)}×</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
}
