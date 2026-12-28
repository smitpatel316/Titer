// Dependent Correlation Comparison Panel (Roadmap S2-175).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeNonoverlappingSteiger, computeOverlappingWilliams, parseStrictFinite } from "../stats/column/steigers-dependent-corr";

export function SteigersDependentCorrPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"overlapping-williams" | "nonoverlapping-steiger">("overlapping-williams");
  const [rjk, setRjk] = useState("0.70");
  const [rjh, setRjh] = useState("0.45");
  const [rkh, setRkh] = useState("0.50");
  const [nVal, setNVal] = useState("100");

  const ovRes = useMemo(() => {
    const v = [rjk, rjh, rkh, nVal].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "All fields must be finite." };
    const [a, b, c, n] = v as number[];
    return computeOverlappingWilliams({ rjk: a, rjh: b, rkh: c, n });
  }, [rjk, rjh, rkh, nVal]);
  const noRes = useMemo(() => {
    const v = [rjk, rjh, rkh, nVal].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "All fields must be finite." };
    const [a, b, c, n] = v as number[];
    return computeNonoverlappingSteiger({ rjk: a, rhm: b, rjh: c, rjm: 0.3, rkh: 0.35, rkm: 0.4, n });
  }, [rjk, rjh, rkh, nVal]);

  const active = tab === "overlapping-williams" ? ovRes : noRes;

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="flex gap-1" role="tablist" aria-label="Dependent correlation tests">
        {([["overlapping-williams", "Overlapping (Williams)"], ["nonoverlapping-steiger", "Non-Overlapping (Steiger)"]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`stg-tab-${id}`} onClick={() => setTab(id)}
            className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>r_jk</span><input data-testid="stg-rjk" value={rjk} onChange={(e) => setRjk(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>{tab === "overlapping-williams" ? "r_jh" : "r_hm"}</span><input value={rjh} onChange={(e) => setRjh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>{tab === "overlapping-williams" ? "r_kh" : "r_jh"}</span><input value={rkh} onChange={(e) => setRkh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>n</span><input value={nVal} onChange={(e) => setNVal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
      </div>
      {!active.ok ? (
        <div role="alert" data-testid="stg-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="stg-output">
            {tab === "overlapping-williams" && ovRes.ok && <span>Williams t: {ovRes.williamsT.toFixed(3)} (p={ovRes.pValue.toFixed(4)})</span>}
            {tab === "nonoverlapping-steiger" && noRes.ok && <span>Steiger Z: {noRes.zScore.toFixed(3)} (p={noRes.pValue.toFixed(4)})</span>}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="stg-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
