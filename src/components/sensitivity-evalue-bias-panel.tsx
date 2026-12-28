// VanderWeele-Ding E-Value Sensitivity Panel (Roadmap S2-179).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRrEvalue, computeSmdHrEvalue, parseStrictFinite } from "../stats/column/sensitivity-evalue-bias";

export function SensitivityEvalueBiasPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"rr-evalue" | "smd-hr-evalue">("rr-evalue");
  const [rr, setRr] = useState("2.5");
  const [ci, setCi] = useState("1.5");
  const [smdVal, setSmdVal] = useState("0.5");

  const rrRes = useMemo(() => {
    const r = parseStrictFinite(rr);
    const c = ci.trim() ? parseStrictFinite(ci) : undefined;
    if (r === null || (ci.trim() && c === null)) return { ok: false as const, error: "RR and CI bound must be finite." };
    return computeRrEvalue({ rr: r, ciLimit: c ?? undefined });
  }, [rr, ci]);
  const smdRes = useMemo(() => {
    const v = parseStrictFinite(smdVal);
    return v === null ? { ok: false as const, error: "Value must be finite." } : computeSmdHrEvalue({ source: "smd", value: v });
  }, [smdVal]);

  const active = tab === "rr-evalue" ? rrRes : smdRes;

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="flex gap-1" role="tablist" aria-label="E-value calculators">
        {([["rr-evalue", "RR / OR E-value"], ["smd-hr-evalue", "Cohen's d / HR"]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`ev-tab-${id}`} onClick={() => setTab(id)}
            className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
        ))}
      </div>
      {tab === "rr-evalue" ? (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>RR / OR estimate</span><input data-testid="ev-rr" value={rr} onChange={(e) => setRr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>CI bound (optional)</span><input value={ci} onChange={(e) => setCi(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        </div>
      ) : (
        <label className="flex flex-col gap-1 text-secondary"><span>Cohen's d</span><input value={smdVal} onChange={(e) => setSmdVal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
      )}
      {!active.ok ? (
        <div role="alert" data-testid="ev-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ev-output">
            {tab === "rr-evalue" && rrRes.ok && <span>E-value: {rrRes.eValuePoint.toFixed(2)} | CI: {rrRes.eValueCi?.toFixed(2) ?? "—"}</span>}
            {tab === "smd-hr-evalue" && smdRes.ok && <span>E-value: {smdRes.eValue.toFixed(2)} (RR≈{smdRes.approxRr.toFixed(2)})</span>}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="ev-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
