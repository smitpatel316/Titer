// siRNA / Plasmid Transfection Master Mix & ddCt Knockdown Dialog (Roadmap D4-62).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDdctKnockdown,
  computePlasmidMasterMix,
  computeSirnaMasterMix,
  parseStrictFinite,
} from "../lib/transfection-ddct-calc";

function Field({ label, testId, value, onChange }: {
  label: string; testId: string; value: string; onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-secondary">
      <span>{label}</span>
      <input data-testid={testId} value={value} onChange={(e) => onChange(e.target.value)}
        className="rounded border border-separator bg-control px-2 py-1 text-primary" />
    </label>
  );
}

export function TransfectionDdctDialog({ open, onClose, onCreateTable }: {
  open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"sirna" | "plasmid" | "ddct">("sirna");
  const [finalNm, setFinalNm] = useState("25");
  const [volMl, setVolMl] = useState("0.5");
  const [stockUm, setStockUm] = useState("20");
  const [ngPerWell, setNgPerWell] = useState("500");
  const [stockNgUl, setStockNgUl] = useState("250");
  const [reagentRatio, setReagentRatio] = useState("3");
  const [wells, setWells] = useState("24");
  const [overage, setOverage] = useState("10");
  const [ctTt, setCtTt] = useState("24.5");
  const [ctRt, setCtRt] = useState("18.0");
  const [ctTc, setCtTc] = useState("22.0");
  const [ctRc, setCtRc] = useState("18.1");
  const [effT, setEffT] = useState("2");
  const [effR, setEffR] = useState("2");

  const num = (vals: string[]) => vals.map(parseStrictFinite);
  const sirnaRes = useMemo(() => {
    const [a, b, c, w, o] = num([finalNm, volMl, stockUm, wells, overage]);
    if ([a, b, c, w, o].some((v) => v === null))
      return { ok: false as const, error: "All siRNA inputs are required." };
    return computeSirnaMasterMix({ finalNm: a!, volumeMlPerWell: b!, stockUm: c!, wells: w!, overagePct: o! });
  }, [finalNm, volMl, stockUm, wells, overage]);
  const plasmidRes = useMemo(() => {
    const [a, b, c, w, o] = num([ngPerWell, stockNgUl, reagentRatio, wells, overage]);
    if ([a, b, c, w, o].some((v) => v === null))
      return { ok: false as const, error: "All plasmid inputs are required." };
    return computePlasmidMasterMix({ ngPerWell: a!, stockNgPerUl: b!, reagentUlPerUg: c!, wells: w!, overagePct: o! });
  }, [ngPerWell, stockNgUl, reagentRatio, wells, overage]);
  const ddctRes = useMemo(() => {
    const [a, b, c, d, e, f] = num([ctTt, ctRt, ctTc, ctRc, effT, effR]);
    if ([a, b, c, d, e, f].some((v) => v === null))
      return { ok: false as const, error: "All four Ct values and both amplification factors are required." };
    return computeDdctKnockdown({ ctTargetTreated: a!, ctRefTreated: b!, ctTargetControl: c!, ctRefControl: d!, efficiencyTarget: e!, efficiencyRef: f! });
  }, [ctTt, ctRt, ctTc, ctRc, effT, effR]);

  const active = tab === "sirna" ? sirnaRes : tab === "plasmid" ? plasmidRes : ddctRes;
  return (
    <Dialog open={open} onClose={onClose} title="Transfection Master Mix & ΔΔCt Knockdown" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? (
        <Button variant="accent" data-testid="tx-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>
      ) : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Transfection calculators">
          {([["sirna", "siRNA Mix"], ["plasmid", "Plasmid Mix"], ["ddct", "ΔΔCt Knockdown"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`tx-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {tab === "sirna" && (<>
            <Field label="Final siRNA (nM)" testId="tx-final-nm" value={finalNm} onChange={setFinalNm} />
            <Field label="Volume per well (mL)" testId="tx-vol-ml" value={volMl} onChange={setVolMl} />
            <Field label="Stock (µM)" testId="tx-stock-um" value={stockUm} onChange={setStockUm} />
          </>)}
          {tab === "plasmid" && (<>
            <Field label="Plasmid per well (ng)" testId="tx-ng-well" value={ngPerWell} onChange={setNgPerWell} />
            <Field label="Stock (ng/µL)" testId="tx-stock-ngul" value={stockNgUl} onChange={setStockNgUl} />
            <Field label="Reagent (µL per µg DNA)" testId="tx-reagent-ratio" value={reagentRatio} onChange={setReagentRatio} />
          </>)}
          {tab !== "ddct" && (<>
            <Field label="Wells" testId="tx-wells" value={wells} onChange={setWells} />
            <Field label="Overage (%)" testId="tx-overage" value={overage} onChange={setOverage} />
          </>)}
          {tab === "ddct" && (<>
            <Field label="Target Ct (treated)" testId="tx-ct-tt" value={ctTt} onChange={setCtTt} />
            <Field label="Reference Ct (treated)" testId="tx-ct-rt" value={ctRt} onChange={setCtRt} />
            <Field label="Target Ct (control)" testId="tx-ct-tc" value={ctTc} onChange={setCtTc} />
            <Field label="Reference Ct (control)" testId="tx-ct-rc" value={ctRc} onChange={setCtRc} />
            <Field label="Target amplification factor (2 = 100%)" testId="tx-eff-target" value={effT} onChange={setEffT} />
            <Field label="Reference amplification factor (2 = 100%)" testId="tx-eff-ref" value={effR} onChange={setEffR} />
          </>)}
        </div>
        {!active.ok ? (
          <div role="alert" data-testid="tx-error" className="rounded bg-control p-2 text-support-red">{active.error}</div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "sirna" && sirnaRes.ok && (<>
              <div className="rounded bg-control p-2"><div className="text-secondary">Stock per well</div>
                <div data-testid="tx-stock-well" className="text-regular-strong text-primary">{sirnaRes.stockUlPerWell.toFixed(3)} µL</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Total stock</div>
                <div data-testid="tx-total-stock" className="text-regular-strong text-primary">{sirnaRes.totalStockUl.toFixed(2)} µL</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Master-mix volume</div>
                <div data-testid="tx-total-vol" className="text-regular-strong text-primary">{sirnaRes.totalVolumeMl.toFixed(2)} mL</div></div>
            </>)}
            {tab === "plasmid" && plasmidRes.ok && (<>
              <div className="rounded bg-control p-2"><div className="text-secondary">Stock per well</div>
                <div data-testid="tx-plasmid-stock-well" className="text-regular-strong text-primary">{plasmidRes.stockUlPerWell.toFixed(3)} µL</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Total DNA</div>
                <div data-testid="tx-total-dna" className="text-regular-strong text-primary">{plasmidRes.totalDnaUg.toFixed(2)} µg</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Total reagent</div>
                <div data-testid="tx-total-reagent" className="text-regular-strong text-primary">{plasmidRes.totalReagentUl.toFixed(2)} µL</div></div>
            </>)}
            {tab === "ddct" && ddctRes.ok && (<>
              <div className="rounded bg-control p-2"><div className="text-secondary">ΔΔCt</div>
                <div data-testid="tx-ddct" className="text-regular-strong text-primary">{ddctRes.ddCt.toFixed(3)}</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Fold change</div>
                <div data-testid="tx-fold" className="text-regular-strong text-primary">{ddctRes.foldChange.toFixed(4)}</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Knockdown</div>
                <div data-testid="tx-knockdown" className="text-regular-strong text-primary">{ddctRes.knockdownPct.toFixed(1)}%</div></div>
            </>)}
          </div>
        )}
      </div>
    </Dialog>
  );
}
