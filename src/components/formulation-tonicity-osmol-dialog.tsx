// Formulation Tonicity & Multi-Excipient Osmolality Dialog (Roadmap D4-97).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeExcipientOsmolality,
  computeFreezingPointTonicity,
  computeNaClEquivTonicity,
  parseExcipientsText,
  parseStrictFinite,
} from "../lib/formulation-tonicity-osmol-calc";

const DEFAULT_EXCIPIENTS = `Name,g/L,MW,i,phi
NaCl,9.0,58.44,2,0.93`;

export function FormulationTonicityOsmolDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"nacl-equiv" | "freezing-point" | "excipient-osmol">("nacl-equiv");
  const [drugMass, setDrugMass] = useState("1.0");
  const [eVal, setEVal] = useState("0.2");
  const [volMl, setVolMl] = useState("100");
  const [drugPct, setDrugPct] = useState("1.0");
  const [dtf1, setDtf1] = useState("0.12");
  const [excText, setExcText] = useState(DEFAULT_EXCIPIENTS);

  const naclRes = useMemo(() => {
    const vals = [drugMass, eVal, volMl].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "Mass, E-value, and volume must be finite." };
    const [m, e, v] = vals as number[];
    return computeNaClEquivTonicity({ drugMassG: m, eValue: e, volumeMl: v });
  }, [drugMass, eVal, volMl]);

  const fpRes = useMemo(() => {
    const vals = [drugPct, dtf1, volMl].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "% w/v, ΔTf1%, and volume must be finite." };
    const [p, d, v] = vals as number[];
    return computeFreezingPointTonicity({ drugPctW_V: p, deltaTf1Pct: d, volumeMl: v });
  }, [drugPct, dtf1, volMl]);

  const osmolRes = useMemo(() => {
    const parsed = parseExcipientsText(excText);
    if (!parsed.ok) return parsed;
    return computeExcipientOsmolality({ excipients: parsed.excipients });
  }, [excText]);

  const activeResult = tab === "nacl-equiv" ? naclRes : tab === "freezing-point" ? fpRes : osmolRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Formulation Tonicity & Multi-Excipient Osmolality"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button variant="accent" data-testid="tonicity-insert-btn" onClick={() => onCreateTable(activeTable)}>Insert Table</Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Tonicity calculators">
          {(
            [
              ["nacl-equiv", "NaCl E-Value"],
              ["freezing-point", "Freezing Point ΔTf"],
              ["excipient-osmol", "Excipient mOsm/L"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`tonicity-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>
              {label}
            </button>
          ))}
        </div>

        {tab === "nacl-equiv" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Drug Mass (g)</span><input value={drugMass} onChange={(e) => setDrugMass(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>E-value</span><input value={eVal} onChange={(e) => setEVal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Volume (mL)</span><input data-testid="tonicity-vol" value={volMl} onChange={(e) => setVolMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "freezing-point" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Drug (% w/v)</span><input value={drugPct} onChange={(e) => setDrugPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>ΔTf 1% (°C)</span><input value={dtf1} onChange={(e) => setDtf1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Volume (mL)</span><input value={volMl} onChange={(e) => setVolMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "excipient-osmol" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Excipients (Name, g/L, MW, i [, phi])</span>
            <textarea rows={4} value={excText} onChange={(e) => setExcText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
          </label>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="tonicity-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{activeResult.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tonicity-output">
            {tab === "nacl-equiv" && naclRes.ok && <span>Adjust: {naclRes.adjustingAgentG.toFixed(2)} g | {naclRes.status}</span>}
            {tab === "freezing-point" && fpRes.ok && <span>Adjust: {fpRes.adjustingPctW_V.toFixed(2)}% w/v ({fpRes.adjustingMassG.toFixed(2)} g)</span>}
            {tab === "excipient-osmol" && osmolRes.ok && <span>Total: {osmolRes.totalMOsmL.toFixed(1)} mOsm/L | {osmolRes.verdict}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
