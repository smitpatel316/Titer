// Flow Staining Index & Spillover Dialog (Roadmap D4-64).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSpillover, computeStainingIndex, parseStrictFinite } from "../lib/flow-staining-spillover-calc";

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

export function FlowStainingSpilloverDialog({ open, onClose, onCreateTable }: {
  open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"staining" | "spillover">("staining");
  const [pos, setPos] = useState("5000");
  const [neg, setNeg] = useState("200");
  const [negRsd, setNegRsd] = useState("80");
  const [primary, setPrimary] = useState("10000");
  const [secondary, setSecondary] = useState("650");
  const [unstained, setUnstained] = useState("150");
  const [unstainedSecondary, setUnstainedSecondary] = useState("150");
  const [primaryRsd, setPrimaryRsd] = useState("1200");
  const stainingRes = useMemo(() => {
    const [a, b, c] = [pos, neg, negRsd].map(parseStrictFinite);
    if ([a, b, c].some((v) => v === null)) return { ok: false as const, error: "Medians and negative rSD are required." };
    return computeStainingIndex({ posMedian: a!, negMedian: b!, negRsd: c! });
  }, [pos, neg, negRsd]);
  const spillRes = useMemo(() => {
    const [a, b, c, d, e, f] = [primary, secondary, unstained, primaryRsd, negRsd, unstainedSecondary].map(parseStrictFinite);
    if ([a, b, c, d, e, f].some((v) => v === null)) return { ok: false as const, error: "All medians and rSDs are required." };
    return computeSpillover({ primaryMedian: a!, secondaryMedian: b!, unstainedPrimaryMedian: c!, unstainedSecondaryMedian: f!, primaryRsd: d!, secondaryNegRsd: e! });
  }, [primary, secondary, unstained, unstainedSecondary, primaryRsd, negRsd]);
  const active = tab === "staining" ? stainingRes : spillRes;
  return (
    <Dialog open={open} onClose={onClose} title="Flow Staining Index & Spillover Spreading" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? (
        <Button variant="accent" data-testid="flowss-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>
      ) : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist">
          {([["staining", "Staining Index"], ["spillover", "Spillover / Spreading"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`flowss-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>
              {label}
            </button>
          ))}
        </div>
        {tab === "staining" && (
          <div className="grid grid-cols-3 gap-2">
            <Field label="Positive median" testId="flowss-pos" value={pos} onChange={setPos} />
            <Field label="Negative median" testId="flowss-neg" value={neg} onChange={setNeg} />
            <Field label="Negative rSD" testId="flowss-neg-rsd" value={negRsd} onChange={setNegRsd} />
          </div>
        )}
        {tab === "spillover" && (
          <div className="grid grid-cols-3 gap-2">
            <Field label="Primary median" testId="flowss-primary" value={primary} onChange={setPrimary} />
            <Field label="Secondary median" testId="flowss-secondary" value={secondary} onChange={setSecondary} />
            <Field label="Unstained median (primary)" testId="flowss-unstained" value={unstained} onChange={setUnstained} />
            <Field label="Unstained median (secondary)" testId="flowss-unstained-secondary" value={unstainedSecondary} onChange={setUnstainedSecondary} />
            <Field label="Primary rSD" testId="flowss-primary-rsd" value={primaryRsd} onChange={setPrimaryRsd} />
            <Field label="Secondary neg rSD" testId="flowss-sec-rsd" value={negRsd} onChange={setNegRsd} />
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="flowss-error" className="rounded bg-control p-2 text-support-red">{active.error}</div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "staining" && stainingRes.ok && (<>
              <div className="rounded bg-control p-2"><div className="text-secondary">Staining index</div>
                <div data-testid="flowss-si" className="text-regular-strong text-primary">{stainingRes.stainingIndex.toFixed(2)}</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Separation (rSD)</div>
                <div data-testid="flowss-sep" className="text-regular-strong text-primary">{stainingRes.separation.toFixed(1)}</div></div>
            </>)}
            {tab === "spillover" && spillRes.ok && (<>
              <div className="rounded bg-control p-2"><div className="text-secondary">Spillover</div>
                <div data-testid="flowss-spill" className="text-regular-strong text-primary">{`${spillRes.spilloverPct.toFixed(2)}%`}</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Resolution loss</div>
                <div data-testid="flowss-loss" className="text-regular-strong text-primary">{`${spillRes.resolutionLossPct.toFixed(1)}%`}</div></div>
            </>)}
          </div>
        )}
      </div>
    </Dialog>
  );
}
