// CNS Brain Partition Kp, Unbound Kp,uu & CSF Ratio Dialog (Roadmap D4-221).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCsfUnboundRatio,
  computeKpTotalPartition,
  computeKpuuUnboundBrain,
  parseStrictFinite,
} from "../lib/pk-brain-kp-uu-unbound-calc";

type Tab = "kp-total-partition" | "kpuu-unbound-brain" | "csf-unbound-ratio";

export function PkBrainKpUuUnboundDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("kp-total-partition");
  const [aucB, setAucB] = useState("200");
  const [aucP, setAucP] = useState("100");
  const [fuB, setFuB] = useState("0.05");
  const [fuP, setFuP] = useState("0.2");
  const [cCsf, setCCsf] = useState("10");

  const kpRes = useMemo(() => {
    const b = parseStrictFinite(aucB);
    const p = parseStrictFinite(aucP);
    return b === null || p === null
      ? { ok: false as const, error: "Exposures must be finite." }
      : computeKpTotalPartition({ aucBrain: b, aucPlasma: p });
  }, [aucB, aucP]);

  const kpuuRes = useMemo(() => {
    const fb = parseStrictFinite(fuB);
    const fp = parseStrictFinite(fuP);
    return fb === null || fp === null
      ? { ok: false as const, error: "Unbound fractions must be finite." }
      : computeKpuuUnboundBrain({ kp: 2, fuBrain: fb, fuPlasma: fp });
  }, [fuB, fuP]);

  const csfRes = useMemo(() => {
    const c = parseStrictFinite(cCsf);
    const fp = parseStrictFinite(fuP);
    return c === null || fp === null
      ? { ok: false as const, error: "CSF concentration and fu_plasma must be finite." }
      : computeCsfUnboundRatio({ cCsf: c, cPlasmaTotal: 100, fuPlasma: fp });
  }, [cCsf, fuP]);

  const active = tab === "kp-total-partition" ? kpRes : tab === "kpuu-unbound-brain" ? kpuuRes : csfRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="CNS Brain Partition Kp & Unbound Kp,uu"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="cns-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="CNS PK calculators">
          {(
            [
              ["kp-total-partition", "Total K_p"],
              ["kpuu-unbound-brain", "Unbound K_p,uu"],
              ["csf-unbound-ratio", "CSF Ratio"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`cns-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "kp-total-partition" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>AUC Brain</span>
              <input data-testid="cns-brain" value={aucB} onChange={(e) => setAucB(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>AUC Plasma</span>
              <input value={aucP} onChange={(e) => setAucP(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "kpuu-unbound-brain" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>fu_brain</span>
              <input value={fuB} onChange={(e) => setFuB(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>fu_plasma</span>
              <input value={fuP} onChange={(e) => setFuP(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "csf-unbound-ratio" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>C_CSF</span>
            <input value={cCsf} onChange={(e) => setCCsf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="cns-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cns-output">
            {tab === "kp-total-partition" && kpRes.ok && <span>Kp={kpRes.kp.toFixed(2)}</span>}
            {tab === "kpuu-unbound-brain" && kpuuRes.ok && <span>Kpuu={kpuuRes.kpuu.toFixed(2)}</span>}
            {tab === "csf-unbound-ratio" && csfRes.ok && <span>CSF/Cu={csfRes.csfToCuPlasma.toFixed(2)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
