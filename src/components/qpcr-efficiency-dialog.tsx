// qPCR Efficiency Dialog (Roadmap D4-71).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeQpcrEfficiency, parseStandardsText, parseStrictFinite } from "../lib/qpcr-efficiency-calc";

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

export function QpcrEfficiencyDialog({ open, onClose, onCreateTable }: {
  open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void;
}) {

  const [tab, setTab] = useState<"standards" | "slope">("standards");
  const [text, setText] = useState("6, 15.1\n5, 18.4\n4, 21.8\n3, 25.1\n2, 28.5\n1, 31.8");
  const [slope, setSlope] = useState("-3.32");
  const stdRes = useMemo(() => {
    const parsed = parseStandardsText(text);
    if (!parsed.ok) return { ok: false as const, error: parsed.error };
    return computeQpcrEfficiency({ standards: parsed.points });
  }, [text]);
  const slopeRes = useMemo(() => {
    const v = parseStrictFinite(slope);
    if (v === null) return { ok: false as const, error: "Slope is required." };
    return computeQpcrEfficiency({ slope: v });
  }, [slope]);
  const active = tab === "standards" ? stdRes : slopeRes;
  return (
    <Dialog open={open} onClose={onClose} title="qPCR Efficiency (Standard Curve)" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? (
        <Button variant="accent" data-testid="qpcr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>
      ) : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist">
          {([["standards", "Standards"], ["slope", "From slope"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`qpcr-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>
              {label}
            </button>
          ))}
        </div>
        {tab === "standards" && (
          <label className="flex flex-col gap-1 text-secondary"><span>log10 quantity, Ct (one standard per row)</span>
            <textarea data-testid="qpcr-standards" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" /></label>
        )}
        {tab === "slope" && (
          <div className="grid grid-cols-3 gap-2">
            <Field label="Standard-curve slope" testId="qpcr-slope" value={slope} onChange={setSlope} />
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="qpcr-error" className="rounded bg-control p-2 text-support-red">{active.error}</div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2"><div className="text-secondary">Efficiency</div>
              <div data-testid="qpcr-eff" className="text-regular-strong text-primary">{`${active.efficiencyPct.toFixed(1)}%`}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">Slope</div>
              <div data-testid="qpcr-slope-out" className="text-regular-strong text-primary">{active.slope.toFixed(3)}</div></div>
            <div className="rounded bg-control p-2"><div className="text-secondary">90–110% band</div>
              <div data-testid="qpcr-band" className="text-regular-strong text-primary">{active.withinBand ? "within" : "outside"}</div></div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
