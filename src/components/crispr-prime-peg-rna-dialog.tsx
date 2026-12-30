// CRISPR Prime Editing pegRNA & PE3 Dialog (Roadmap D4-256).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computePe3NickDistance,
  computePegRnaPbsRttTm,
  computePrimePlasmidRatio,
  parseStrictFinite,
} from "../lib/crispr-prime-peg-rna-calc";

type Tab = "pegrna-pbs-rtt-tm" | "pe3-nick-distance" | "prime-plasmid-ratio";

export function CrisprPrimePegRnaDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("pegrna-pbs-rtt-tm");
  const [pbsLen, setPbsLen] = useState("13");
  const [pbsGc, setPbsGc] = useState("50");
  const [rttLen, setRttLen] = useState("16");
  const [pegCut, setPegCut] = useState("100");
  const [nickCut, setNickCut] = useState("160");
  const [peNg, setPeNg] = useState("750");
  const [pegNg, setPegNg] = useState("250");
  const [nickNg, setNickNg] = useState("83");

  const tmRes = useMemo(() => {
    const p = parseStrictFinite(pbsLen);
    const g = parseStrictFinite(pbsGc);
    const r = parseStrictFinite(rttLen);
    return p === null || g === null || r === null
      ? { ok: false as const, error: "PBS, GC%, and RTT must be finite." }
      : computePegRnaPbsRttTm({ pbsLen: p, pbsGcPct: g, rttLen: r });
  }, [pbsLen, pbsGc, rttLen]);

  const nickRes = useMemo(() => {
    const a = parseStrictFinite(pegCut);
    const b = parseStrictFinite(nickCut);
    return a === null || b === null
      ? { ok: false as const, error: "Cut coordinates must be finite." }
      : computePe3NickDistance({ pegrnaCutPos: a, nickCutPos: b });
  }, [pegCut, nickCut]);

  const mixRes = useMemo(() => {
    const pe = parseStrictFinite(peNg);
    const pg = parseStrictFinite(pegNg);
    const nk = parseStrictFinite(nickNg);
    return pe === null || pg === null || nk === null
      ? { ok: false as const, error: "Plasmid masses must be finite." }
      : computePrimePlasmidRatio({ peMaxNg: pe, pegrnaNg: pg, nickNg: nk });
  }, [peNg, pegNg, nickNg]);

  const active = tab === "pegrna-pbs-rtt-tm" ? tmRes : tab === "pe3-nick-distance" ? nickRes : mixRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="CRISPR Prime Editing pegRNA Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="peg-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Prime editing modes">
          {(
            [
              ["pegrna-pbs-rtt-tm", "PBS/RTT Tm"],
              ["pe3-nick-distance", "PE3 Nick"],
              ["prime-plasmid-ratio", "Plasmid Mix"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`peg-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "pegrna-pbs-rtt-tm" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>PBS (nt)</span>
              <input data-testid="peg-pbs" value={pbsLen} onChange={(e) => setPbsLen(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>PBS GC%</span>
              <input value={pbsGc} onChange={(e) => setPbsGc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>RTT (nt)</span>
              <input value={rttLen} onChange={(e) => setRttLen(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "pe3-nick-distance" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>pegRNA Cut (bp)</span>
              <input value={pegCut} onChange={(e) => setPegCut(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Nick Cut (bp)</span>
              <input value={nickCut} onChange={(e) => setNickCut(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "prime-plasmid-ratio" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>PE Max (ng)</span>
              <input value={peNg} onChange={(e) => setPeNg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>pegRNA (ng)</span>
              <input value={pegNg} onChange={(e) => setPegNg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>ngRNA (ng)</span>
              <input value={nickNg} onChange={(e) => setNickNg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="peg-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="peg-output">
            {tab === "pegrna-pbs-rtt-tm" && tmRes.ok && <span>Tm={tmRes.pbsTmC.toFixed(1)} °C</span>}
            {tab === "pe3-nick-distance" && nickRes.ok && <span>Dist={nickRes.distanceBp} bp</span>}
            {tab === "prime-plasmid-ratio" && mixRes.ok && <span>Total={mixRes.totalDnaNg.toFixed(0)} ng</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
