// GRO-seq Nascent RNA Dialog (Roadmap D4-278).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeGroAntisenseRatio,
  computeGroPausingIndex,
  computeGroRunonRxn,
  parseStrictFinite,
} from "../lib/gro-seq-nascent-rna-calc";

type Tab = "gro-pausing-index" | "gro-runon-rxn" | "gro-antisense-ratio";

export function GroSeqNascentRnaDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("gro-pausing-index");
  const [prom, setProm] = useState("18");
  const [body, setBody] = useState("4");
  const [nRxn, setNRxn] = useState("8");
  const [sense, setSense] = useState("500");
  const [anti, setAnti] = useState("125");

  const pRes = useMemo(() => {
    const a = parseStrictFinite(prom), b = parseStrictFinite(body);
    return a === null || b === null
      ? { ok: false as const, error: "RPKM values must be finite." }
      : computeGroPausingIndex({ promoterRpkm: a, bodyRpkm: b });
  }, [prom, body]);

  const rRes = useMemo(() => {
    const n = parseStrictFinite(nRxn);
    return n === null ? { ok: false as const, error: "Reaction count must be finite." } : computeGroRunonRxn({ nReactions: n });
  }, [nRxn]);

  const aRes = useMemo(() => {
    const s = parseStrictFinite(sense), a = parseStrictFinite(anti);
    return s === null || a === null
      ? { ok: false as const, error: "Counts must be finite." }
      : computeGroAntisenseRatio({ senseCounts: s, antisenseCounts: a });
  }, [sense, anti]);

  const active = tab === "gro-pausing-index" ? pRes : tab === "gro-runon-rxn" ? rRes : aRes;

  return (
    <Dialog open={open} onClose={onClose} title="GRO-seq Nascent RNA Planner">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([
            ["gro-pausing-index", "Pausing Index"],
            ["gro-runon-rxn", "Run-On Mix"],
            ["gro-antisense-ratio", "Antisense"],
          ] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`gro-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>
              {label}
            </button>
          ))}
        </div>
        {tab === "gro-pausing-index" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Promoter RPKM</span><input data-testid="gro-prom" value={prom} onChange={(e) => setProm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Gene Body RPKM</span><input value={body} onChange={(e) => setBody(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "gro-runon-rxn" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Reactions</span><input value={nRxn} onChange={(e) => setNRxn(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        )}
        {tab === "gro-antisense-ratio" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Sense</span><input value={sense} onChange={(e) => setSense(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Antisense</span><input value={anti} onChange={(e) => setAnti(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="gro-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gro-output">
              {tab === "gro-pausing-index" && pRes.ok && `PI=${pRes.pausingIndex.toFixed(2)}`}
              {tab === "gro-runon-rxn" && rRes.ok && `NRO=${rRes.nroBufferUl.toFixed(0)} µL`}
              {tab === "gro-antisense-ratio" && aRes.ok && `S/AS=${aRes.senseAntisenseRatio.toFixed(2)}`}
            </div>
            {onCreateTable && <Button data-testid="gro-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
