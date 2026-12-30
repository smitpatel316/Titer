// PRO-seq Run-On Dialog (Roadmap D4-282).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeProseqBiotinNtp,
  computeProseqPauseEscape,
  computeProseqSpikeinNorm,
  parseStrictFinite,
} from "../lib/pro-seq-runon-calc";

type Tab = "proseq-biotin-ntp" | "proseq-spikein-norm" | "proseq-pause-escape";

export function ProSeqRunonDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("proseq-biotin-ntp");
  const [nRxn, setNRxn] = useState("6");
  const [refSp, setRefSp] = useState("100000");
  const [samSp, setSamSp] = useState("80000");
  const [piTrt, setPiTrt] = useState("2");
  const [piCtl, setPiCtl] = useState("4");

  const mixRes = useMemo(() => {
    const n = parseStrictFinite(nRxn);
    return n === null ? { ok: false as const, error: "Reactions must be finite." } : computeProseqBiotinNtp({ nReactions: n });
  }, [nRxn]);

  const spRes = useMemo(() => {
    const r = parseStrictFinite(refSp), s = parseStrictFinite(samSp);
    return r === null || s === null
      ? { ok: false as const, error: "Spike-in reads must be finite." }
      : computeProseqSpikeinNorm({ refSpikeReads: r, sampleSpikeReads: s });
  }, [refSp, samSp]);

  const peRes = useMemo(() => {
    const t = parseStrictFinite(piTrt), c = parseStrictFinite(piCtl);
    return t === null || c === null
      ? { ok: false as const, error: "Pause indices must be finite." }
      : computeProseqPauseEscape({ pauseIndexTreated: t, pauseIndexControl: c });
  }, [piTrt, piCtl]);

  const active = tab === "proseq-biotin-ntp" ? mixRes : tab === "proseq-spikein-norm" ? spRes : peRes;

  return (
    <Dialog open={open} onClose={onClose} title="PRO-seq Run-On Calculator">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([
            ["proseq-biotin-ntp", "Biotin-NTP"],
            ["proseq-spikein-norm", "Spike-In"],
            ["proseq-pause-escape", "Pause Escape"],
          ] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`pro-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>
              {label}
            </button>
          ))}
        </div>
        {tab === "proseq-biotin-ntp" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Reactions</span><input data-testid="pro-rxn" value={nRxn} onChange={(e) => setNRxn(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        )}
        {tab === "proseq-spikein-norm" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Ref Spike</span><input value={refSp} onChange={(e) => setRefSp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Sample Spike</span><input value={samSp} onChange={(e) => setSamSp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "proseq-pause-escape" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>PI Treated</span><input value={piTrt} onChange={(e) => setPiTrt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>PI Control</span><input value={piCtl} onChange={(e) => setPiCtl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="pro-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pro-output">
              {tab === "proseq-biotin-ntp" && mixRes.ok && `NRO=${mixRes.nroBufferUl.toFixed(0)} µL`}
              {tab === "proseq-spikein-norm" && spRes.ok && `Scale=${spRes.scaleFactor.toFixed(2)}`}
              {tab === "proseq-pause-escape" && peRes.ok && `log2FC=${peRes.log2Fc.toFixed(2)}`}
            </div>
            {onCreateTable && <Button data-testid="pro-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
