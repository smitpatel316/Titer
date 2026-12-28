// siRNA / Plasmid Transfection & Knockdown Dialog (Roadmap D4-62).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeKnockdownDdCt,
  computePlasmidMix,
  computeSirnaMix,
  parseStrictFinite,
} from "../lib/sirna-transfection-calc";

export function SirnaTransfectionDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"sirna" | "plasmid" | "knockdown">("sirna");

  const [targetNm, setTargetNm] = useState("20");
  const [wellVol, setWellVol] = useState("500");
  const [stockUm, setStockUm] = useState("10");
  const [reagUl, setReagUl] = useState("1.5");
  const [nWells, setNWells] = useState("10");
  const [overage, setOverage] = useState("10");

  const [dnaNg, setDnaNg] = useState("500");
  const [stockNgUl, setStockNgUl] = useState("250");
  const [ratio, setRatio] = useState("3");

  const [ctTT, setCtTT] = useState("24.0");
  const [ctRT, setCtRT] = useState("18.0");
  const [ctTC, setCtTC] = useState("22.0");
  const [ctRC, setCtRC] = useState("18.0");

  const sirnaRes = useMemo(() => {
    const vals = [targetNm, wellVol, stockUm, reagUl, nWells, overage].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All siRNA inputs are required." };
    }
    const [vt, vw, vs, vr, vn, vo] = vals as number[];
    return computeSirnaMix({
      targetNm: vt,
      wellVolUl: vw,
      stockUm: vs,
      reagentPerWellUl: vr,
      nWells: vn,
      overagePct: vo,
    });
  }, [targetNm, wellVol, stockUm, reagUl, nWells, overage]);

  const plasmidRes = useMemo(() => {
    const vals = [dnaNg, stockNgUl, ratio, nWells, overage].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All plasmid inputs are required." };
    }
    const [vd, vs, vr, vn, vo] = vals as number[];
    return computePlasmidMix({
      dnaNgPerWell: vd,
      stockNgUl: vs,
      ratioUlPerUg: vr,
      nWells: vn,
      overagePct: vo,
    });
  }, [dnaNg, stockNgUl, ratio, nWells, overage]);

  const kdRes = useMemo(() => {
    const vals = [ctTT, ctRT, ctTC, ctRC].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All four Ct values are required." };
    }
    const [vtt, vrt, vtc, vrc] = vals as number[];
    return computeKnockdownDdCt({
      ctTargetTreated: vtt,
      ctRefTreated: vrt,
      ctTargetCtrl: vtc,
      ctRefCtrl: vrc,
    });
  }, [ctTT, ctRT, ctTC, ctRC]);

  const activeResult = tab === "sirna" ? sirnaRes : tab === "plasmid" ? plasmidRes : kdRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="siRNA / Plasmid Transfection & Knockdown Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="tx-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Transfection calculators">
          {(
            [
              ["sirna", "siRNA Master Mix"],
              ["plasmid", "Plasmid Mix"],
              ["knockdown", "ΔΔCt Knockdown"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`tx-tab-${id}`}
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

        {tab === "sirna" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target [siRNA] (nM)</span>
              <input data-testid="tx-nm" value={targetNm} onChange={(e) => setTargetNm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Well Vol (µL)</span>
              <input data-testid="tx-wvol" value={wellVol} onChange={(e) => setWellVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Stock (µM)</span>
              <input data-testid="tx-stock" value={stockUm} onChange={(e) => setStockUm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Reagent / well (µL)</span>
              <input data-testid="tx-reag" value={reagUl} onChange={(e) => setReagUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Wells</span>
              <input data-testid="tx-wells" value={nWells} onChange={(e) => setNWells(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Overage (%)</span>
              <input data-testid="tx-over" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "plasmid" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>DNA / well (ng)</span>
              <input data-testid="tx-dna" value={dnaNg} onChange={(e) => setDnaNg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Stock (ng/µL)</span>
              <input data-testid="tx-sng" value={stockNgUl} onChange={(e) => setStockNgUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ratio (µL/µg)</span>
              <input data-testid="tx-ratio" value={ratio} onChange={(e) => setRatio(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "knockdown" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ct Target (Trt)</span>
              <input data-testid="tx-ct-tt" value={ctTT} onChange={(e) => setCtTT(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ct Ref (Trt)</span>
              <input data-testid="tx-ct-rt" value={ctRT} onChange={(e) => setCtRT(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ct Target (Ctrl)</span>
              <input data-testid="tx-ct-tc" value={ctTC} onChange={(e) => setCtTC(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ct Ref (Ctrl)</span>
              <input data-testid="tx-ct-rc" value={ctRC} onChange={(e) => setCtRC(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="tx-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "sirna" && sirnaRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">pmol / Well</div>
                  <div data-testid="tx-pmol" className="text-regular-strong text-primary">
                    {sirnaRes.pmolPerWell.toFixed(2)} pmol
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Total siRNA Stock</div>
                  <div data-testid="tx-total-s" className="text-regular-strong text-primary">
                    {sirnaRes.totalStockUl.toFixed(2)} µL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Total Reagent</div>
                  <div data-testid="tx-total-r" className="text-regular-strong text-primary">
                    {sirnaRes.totalReagentUl.toFixed(2)} µL
                  </div>
                </div>
              </>
            )}
            {tab === "plasmid" && plasmidRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Total DNA Vol</div>
                  <div data-testid="tx-p-dna" className="text-regular-strong text-primary">
                    {plasmidRes.totalDnaUl.toFixed(2)} µL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Total Reagent</div>
                  <div data-testid="tx-p-reag" className="text-regular-strong text-primary">
                    {plasmidRes.totalReagentUl.toFixed(2)} µL
                  </div>
                </div>
              </>
            )}
            {tab === "knockdown" && kdRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">ΔΔCt</div>
                  <div data-testid="tx-ddct" className="text-regular-strong text-primary">
                    {kdRes.ddCt.toFixed(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Relative Expr</div>
                  <div data-testid="tx-expr" className="text-regular-strong text-primary">
                    {kdRes.relExpr.toFixed(3)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">% Knockdown</div>
                  <div data-testid="tx-kd" className="text-regular-strong text-primary">
                    {kdRes.knockdownPct.toFixed(1)}%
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
