// MWCO Spin Ultrafiltration, Diafiltration & Sizing Dialog (Roadmap D4-218).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDiafiltrationExchange,
  computeFoldConcentration,
  computeMwcoRetentionSizing,
  parseStrictFinite,
} from "../lib/ultrafiltration-mwco-conc-calc";

type Tab = "fold-concentration" | "diafiltration-exchange" | "mwco-retention-sizing";

export function UltrafiltrationMwcoConcDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("fold-concentration");
  const [vInit, setVInit] = useState("10");
  const [vFinal, setVFinal] = useState("2");
  const [cInit, setCInit] = useState("1");
  const [washes, setWashes] = useState("3");
  const [mwKda, setMwKda] = useState("100");

  const fcRes = useMemo(() => {
    const vi = parseStrictFinite(vInit);
    const vf = parseStrictFinite(vFinal);
    const ci = parseStrictFinite(cInit);
    return vi === null || vf === null || ci === null
      ? { ok: false as const, error: "Volumes and concentration must be finite." }
      : computeFoldConcentration({ initialVolMl: vi, finalVolMl: vf, initialConcMgMl: ci });
  }, [vInit, vFinal, cInit]);

  const dfRes = useMemo(() => {
    const w = parseStrictFinite(washes);
    return w === null
      ? { ok: false as const, error: "Wash count must be a finite integer." }
      : computeDiafiltrationExchange({ retentateVolMl: 1, dilutionVolPerWashMl: 9, nWashes: w });
  }, [washes]);

  const mwRes = useMemo(() => {
    const m = parseStrictFinite(mwKda);
    return m === null
      ? { ok: false as const, error: "Protein MW must be finite." }
      : computeMwcoRetentionSizing({ proteinMwKda: m });
  }, [mwKda]);

  const active = tab === "fold-concentration" ? fcRes : tab === "diafiltration-exchange" ? dfRes : mwRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="MWCO Ultrafiltration & Diafiltration"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="mwco-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Ultrafiltration calculators">
          {(
            [
              ["fold-concentration", "Concentration"],
              ["diafiltration-exchange", "Diafiltration"],
              ["mwco-retention-sizing", "MWCO Sizing"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`mwco-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "fold-concentration" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>V_init (mL)</span>
              <input value={vInit} onChange={(e) => setVInit(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>V_final (mL)</span>
              <input data-testid="mwco-vfinal" value={vFinal} onChange={(e) => setVFinal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>C_init (mg/mL)</span>
              <input value={cInit} onChange={(e) => setCInit(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "diafiltration-exchange" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Wash Cycles (1 mL + 9 mL each)</span>
            <input value={washes} onChange={(e) => setWashes(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "mwco-retention-sizing" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Protein MW (kDa)</span>
            <input value={mwKda} onChange={(e) => setMwKda(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="mwco-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mwco-output">
            {tab === "fold-concentration" && fcRes.ok && <span>Fold={fcRes.foldFactor.toFixed(1)}× · C={fcRes.finalConcMgMl.toFixed(2)}</span>}
            {tab === "diafiltration-exchange" && dfRes.ok && <span>Exchanged={dfRes.bufferExchangedPct.toFixed(1)}%</span>}
            {tab === "mwco-retention-sizing" && mwRes.ok && <span>Filter={mwRes.standardFilterKda === null ? "none ≤ max" : `${mwRes.standardFilterKda} kDa`}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
