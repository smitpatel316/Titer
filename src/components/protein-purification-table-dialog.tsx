// Protein Purification Table, Cell Lysis & A280 Dialog (Roadmap D4-59).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeA280Concentration,
  computeLysisYield,
  computePurificationTable,
  parseStrictFinite,
} from "../lib/protein-purification-table";

const DEFAULT_STEPS = [
  "Crude lysate, 100, 10.0, 20.0",
  "Salt cut, 40, 8.0, 40.0",
  "Affinity (Ni-NTA), 10, 4.0, 120.0",
  "SEC polish, 5, 2.0, 200.0",
].join("\n");

export function ProteinPurificationTableDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"table" | "lysis" | "ext">("table");
  const [stepsText, setStepsText] = useState(DEFAULT_STEPS);

  const [pelletG, setPelletG] = useState("10");
  const [mlPerG, setMlPerG] = useState("5");
  const [targetMg, setTargetMg] = useState("40");
  const [cultureL, setCultureL] = useState("2");

  const [a280, setA280] = useState("1.5");
  const [a260, setA260] = useState("0.85");
  const [dil, setDil] = useState("2");
  const [e01, setE01] = useState("1.5");
  const [pathCm, setPathCm] = useState("1.0");
  const [mwKda, setMwKda] = useState("50");

  const tableRes = useMemo(() => computePurificationTable(stepsText), [stepsText]);

  const lysisRes = useMemo(() => {
    const vals = [pelletG, mlPerG, targetMg, cultureL].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All lysis yield fields are required." };
    }
    const [vp, vm, vt, vc] = vals as number[];
    return computeLysisYield({
      pelletMassG: vp,
      mlPerGram: vm,
      totalTargetMg: vt,
      cultureVolL: vc,
    });
  }, [pelletG, mlPerG, targetMg, cultureL]);

  const extRes = useMemo(() => {
    const vals = [a280, a260, dil, e01, pathCm, mwKda].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All A280/A260 fields are required." };
    }
    const [va280, va260, vdil, ve01, vpath, vmw] = vals as number[];
    return computeA280Concentration({
      a280: va280,
      a260: va260,
      dilutionFactor: vdil,
      e01Pct: ve01,
      pathCm: vpath,
      mwKda: vmw,
    });
  }, [a280, a260, dil, e01, pathCm, mwKda]);

  const activeResult = tab === "table" ? tableRes : tab === "lysis" ? lysisRes : extRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Cell Lysis & Protein Purification Yield Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="purif-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Protein purification calculators">
          {(
            [
              ["table", "Purification Table"],
              ["lysis", "Cell Lysis Yield"],
              ["ext", "A280 / Purity"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`purif-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "table" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Steps (Name, Vol mL, Conc mg/mL, Activity U/mL)</span>
            <textarea
              data-testid="purif-steps"
              rows={4}
              value={stepsText}
              onChange={(e) => setStepsText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
            />
          </label>
        )}

        {tab === "lysis" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Pellet (g)</span>
              <input data-testid="purif-pellet" value={pelletG} onChange={(e) => setPelletG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>mL / g buffer</span>
              <input data-testid="purif-mlg" value={mlPerG} onChange={(e) => setMlPerG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target (mg)</span>
              <input data-testid="purif-target" value={targetMg} onChange={(e) => setTargetMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Culture (L)</span>
              <input data-testid="purif-culture" value={cultureL} onChange={(e) => setCultureL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "ext" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>A280</span>
              <input data-testid="purif-a280" value={a280} onChange={(e) => setA280(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>A260</span>
              <input data-testid="purif-a260" value={a260} onChange={(e) => setA260(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Dilution Factor</span>
              <input data-testid="purif-dil" value={dil} onChange={(e) => setDil(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>E0.1% (1 mg/mL)</span>
              <input data-testid="purif-e01" value={e01} onChange={(e) => setE01(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Pathlength (cm)</span>
              <input data-testid="purif-path" value={pathCm} onChange={(e) => setPathCm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>MW (kDa)</span>
              <input data-testid="purif-mw" value={mwKda} onChange={(e) => setMwKda(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "table" && tableRes.ok && tableRes.warnings.length > 0 && (
          <div role="alert" data-testid="purif-warning" className="rounded bg-control p-2 text-support-red">
            {tableRes.warnings.join(" ")}
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="purif-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "table" && tableRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Final Fold Purification</div>
                  <div data-testid="purif-fold" className="text-regular-strong text-primary">
                    {tableRes.finalFold.toFixed(1)}×
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Overall Yield</div>
                  <div data-testid="purif-yield" className="text-regular-strong text-primary">
                    {tableRes.finalYieldPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Steps</div>
                  <div className="text-regular-strong text-primary">{tableRes.steps.length}</div>
                </div>
              </>
            )}
            {tab === "lysis" && lysisRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Buffer Vol</div>
                  <div data-testid="purif-bvol" className="text-regular-strong text-primary">
                    {lysisRes.bufferVolMl.toFixed(1)} mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Yield / g</div>
                  <div data-testid="purif-mgg" className="text-regular-strong text-primary">
                    {lysisRes.yieldMgPerG.toFixed(2)} mg/g
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Yield / L</div>
                  <div data-testid="purif-mgl" className="text-regular-strong text-primary">
                    {lysisRes.yieldMgPerL.toFixed(2)} mg/L
                  </div>
                </div>
              </>
            )}
            {tab === "ext" && extRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Concentration</div>
                  <div data-testid="purif-conc" className="text-regular-strong text-primary">
                    {extRes.concMgMl.toFixed(2)} mg/mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Molarity</div>
                  <div data-testid="purif-um" className="text-regular-strong text-primary">
                    {extRes.concUm.toFixed(1)} µM
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">A260 / A280</div>
                  <div data-testid="purif-purity" className="text-regular-strong text-primary">
                    {extRes.purityStatus}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
