// High-Dose Methotrexate & Leucovorin Rescue PK Dialog (Roadmap D4-241).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeLeucovorinRescueDose,
  computeMtxEliminationHalfLife,
  computeMtxNomogramRisk,
  parseStrictFinite,
} from "../lib/methotrexate-leucovorin-pk-calc";

type Tab = "mtx-elimination-half-life" | "mtx-nomogram-risk" | "leucovorin-rescue-dose";

export function MethotrexateLeucovorinPkDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("mtx-elimination-half-life");
  const [c1, setC1] = useState("10");
  const [c2, setC2] = useState("1");
  const [dt, setDt] = useState("24");
  const [hrs, setHrs] = useState("48");
  const [bsa, setBsa] = useState("1.8");

  const hlRes = useMemo(() => {
    const v1 = parseStrictFinite(c1);
    const v2 = parseStrictFinite(c2);
    const t = parseStrictFinite(dt);
    return v1 === null || v2 === null || t === null
      ? { ok: false as const, error: "C1, C2, and Δt must be finite." }
      : computeMtxEliminationHalfLife({ c1Um: v1, c2Um: v2, deltaTHr: t });
  }, [c1, c2, dt]);

  const nomRes = useMemo(() => {
    const h = parseStrictFinite(hrs);
    const v2 = parseStrictFinite(c2);
    return h === null || v2 === null
      ? { ok: false as const, error: "Time and MTX level must be finite." }
      : computeMtxNomogramRisk({ hoursPostStart: h, mtxLevelUm: v2 });
  }, [hrs, c2]);

  const lcvRes = useMemo(() => {
    const b = parseStrictFinite(bsa);
    const v2 = parseStrictFinite(c2);
    return b === null || v2 === null
      ? { ok: false as const, error: "BSA and MTX level must be finite." }
      : computeLeucovorinRescueDose({ bsaM2: b, mtxLevelUm: v2 });
  }, [bsa, c2]);

  const active = tab === "mtx-elimination-half-life" ? hlRes : tab === "mtx-nomogram-risk" ? nomRes : lcvRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="HDMTX Kinetics & Leucovorin Rescue PK"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="mtx-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="MTX PK modes">
          {(
            [
              ["mtx-elimination-half-life", "Half-Life"],
              ["mtx-nomogram-risk", "Nomogram"],
              ["leucovorin-rescue-dose", "Leucovorin"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`mtx-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "mtx-elimination-half-life" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>C1 (µM)</span>
              <input data-testid="mtx-c1" value={c1} onChange={(e) => setC1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>C2 (µM)</span>
              <input value={c2} onChange={(e) => setC2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Δt (hr)</span>
              <input value={dt} onChange={(e) => setDt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "mtx-nomogram-risk" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Hours Post-Start (uses C2 µM)</span>
            <input value={hrs} onChange={(e) => setHrs(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "leucovorin-rescue-dose" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>BSA (m², uses C2 µM)</span>
            <input value={bsa} onChange={(e) => setBsa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="mtx-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mtx-output">
            {tab === "mtx-elimination-half-life" && hlRes.ok && <span>t1/2={hlRes.halfLifeHr.toFixed(2)} hr</span>}
            {tab === "mtx-nomogram-risk" && nomRes.ok && <span>Thr={nomRes.thresholdUm.toFixed(2)} µM</span>}
            {tab === "leucovorin-rescue-dose" && lcvRes.ok && <span>Dose={lcvRes.totalDoseMg.toFixed(0)} mg</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
