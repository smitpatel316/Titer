// RIP-seq RNA IP Dialog (Roadmap D4-280).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeRipBeadAntibody,
  computeRipFoldEnrichment,
  computeRipPctInput,
  parseStrictFinite,
} from "../lib/rip-seq-rna-ip-calc";

type Tab = "rip-fold-enrichment" | "rip-pct-input" | "rip-bead-antibody";

export function RipSeqRnaIpDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("rip-fold-enrichment");
  const [ipSig, setIpSig] = useState("80");
  const [iggSig, setIggSig] = useState("10");
  const [ctIn, setCtIn] = useState("24");
  const [ctIp, setCtIp] = useState("22");
  const [dil, setDil] = useState("10");
  const [abUg, setAbUg] = useState("5");

  const feRes = useMemo(() => {
    const a = parseStrictFinite(ipSig), b = parseStrictFinite(iggSig);
    return a === null || b === null
      ? { ok: false as const, error: "Signals must be finite." }
      : computeRipFoldEnrichment({ ipSignal: a, iggSignal: b });
  }, [ipSig, iggSig]);

  const pctRes = useMemo(() => {
    const i = parseStrictFinite(ctIn), p = parseStrictFinite(ctIp), d = parseStrictFinite(dil);
    return i === null || p === null || d === null
      ? { ok: false as const, error: "Ct and dilution must be finite." }
      : computeRipPctInput({ ctInput: i, ctIp: p, dilutionFactor: d });
  }, [ctIn, ctIp, dil]);

  const beadRes = useMemo(() => {
    const a = parseStrictFinite(abUg);
    return a === null ? { ok: false as const, error: "Antibody mass must be finite." } : computeRipBeadAntibody({ antibodyUg: a });
  }, [abUg]);

  const active = tab === "rip-fold-enrichment" ? feRes : tab === "rip-pct-input" ? pctRes : beadRes;

  return (
    <Dialog open={open} onClose={onClose} title="RIP-seq RNA IP Calculator">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([
            ["rip-fold-enrichment", "Enrichment"],
            ["rip-pct-input", "% Input"],
            ["rip-bead-antibody", "Beads"],
          ] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`rip-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>
              {label}
            </button>
          ))}
        </div>
        {tab === "rip-fold-enrichment" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>IP Signal</span><input data-testid="rip-ip" value={ipSig} onChange={(e) => setIpSig(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>IgG Signal</span><input value={iggSig} onChange={(e) => setIggSig(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "rip-pct-input" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Ct Input</span><input value={ctIn} onChange={(e) => setCtIn(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Ct IP</span><input value={ctIp} onChange={(e) => setCtIp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Dilution</span><input value={dil} onChange={(e) => setDil(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "rip-bead-antibody" && (
          <label className="flex flex-col gap-1 text-secondary"><span>Antibody (µg)</span><input value={abUg} onChange={(e) => setAbUg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="rip-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rip-output">
              {tab === "rip-fold-enrichment" && feRes.ok && `FE=${feRes.foldEnrichment.toFixed(2)}x`}
              {tab === "rip-pct-input" && pctRes.ok && `%In=${pctRes.pctInput.toFixed(1)}%`}
              {tab === "rip-bead-antibody" && beadRes.ok && `Beads=${beadRes.beadSlurryUl.toFixed(1)} µL`}
            </div>
            {onCreateTable && <Button data-testid="rip-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
