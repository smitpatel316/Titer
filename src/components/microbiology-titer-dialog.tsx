// Microbiology & Virology Titer Dialog: CFU/mL, Reed-Muench TCID50/mL & MOI (Roadmap D4-18).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCfuTiter,
  computeMoiPlan,
  computeReedMuenchTcid50,
} from "../lib/microbiology-titer";

const DEFAULT_CFU = [
  { dilutionFactor: 1e-4, volumePlatedMl: 0.1, colonies: 185 },
  { dilutionFactor: 1e-4, volumePlatedMl: 0.1, colonies: 195 },
  { dilutionFactor: 1e-5, volumePlatedMl: 0.1, colonies: 20 },
];

const DEFAULT_TCID = [
  { log10Dilution: -1, positive: 8, total: 8 },
  { log10Dilution: -2, positive: 8, total: 8 },
  { log10Dilution: -3, positive: 6, total: 8 },
  { log10Dilution: -4, positive: 2, total: 8 },
  { log10Dilution: -5, positive: 0, total: 8 },
];

export function MicrobiologyTiterDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"cfu" | "tcid" | "moi">("cfu");
  const [inoculumMl, setInoculumMl] = useState("0.1");
  const [moi, setMoi] = useState("0.5");
  const [cells, setCells] = useState("1000000");
  const [titer, setTiter] = useState("100000000");

  const cfu = useMemo(() => computeCfuTiter(DEFAULT_CFU), []);
  const tcid = useMemo(
    () => computeReedMuenchTcid50(DEFAULT_TCID, Number(inoculumMl)),
    [inoculumMl],
  );
  const moiRes = useMemo(
    () =>
      computeMoiPlan({
        targetMoi: Number(moi),
        cellCount: Number(cells),
        titerPerMl: Number(titer),
      }),
    [moi, cells, titer],
  );

  const activeTable =
    tab === "cfu" && !("error" in cfu)
      ? cfu.table
      : tab === "tcid" && !("error" in tcid)
        ? tcid.table
        : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Microbiology CFU/mL, TCID50 & MOI Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="mb-create-table"
            onClick={() => onCreateTable(activeTable)}
          >
            Create Titer Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Titer method">
          {(
            [
              ["cfu", "CFU/mL (FDA BAM)"],
              ["tcid", "TCID50 (Reed-Muench)"],
              ["moi", "MOI Calculator"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`mb-tab-${id}`}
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

        {tab === "cfu" && !("error" in cfu) && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Weighted CFU/mL</div>
                <div data-testid="mb-cfu" className="text-regular-strong text-primary">
                  {cfu.weightedCfuPerMl.toExponential(2)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">log₁₀ CFU/mL</div>
                <div className="text-regular-strong text-primary">
                  {cfu.log10CfuPerMl !== null ? cfu.log10CfuPerMl.toFixed(2) : "—"}
                </div>
              </div>
            </div>
            {cfu.warnings.length > 0 && (
              <ul data-testid="mb-warnings" className="list-disc pl-5 text-support-red">
                {cfu.warnings.map((w) => <li key={w}>{w}</li>)}
              </ul>
            )}
          </div>
        )}

        {tab === "tcid" && (
          <div className="flex flex-col gap-2">
            <label className="flex w-44 flex-col gap-1 text-secondary">
              <span>Inoculum volume (mL)</span>
              <input data-testid="mb-inoc" type="number" step="0.05" value={inoculumMl} onChange={(e) => setInoculumMl(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
            </label>
            {"error" in tcid ? (
              <p className="text-support-red">{tcid.error}</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">TCID50 / mL</div>
                  <div data-testid="mb-tcid" className="text-regular-strong text-primary">
                    {tcid.tcid50PerMl.toExponential(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Est. PFU / mL</div>
                  <div className="text-regular-strong text-primary">
                    {tcid.estimatedPfuPerMl.toExponential(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Prop. distance</div>
                  <div className="text-regular-strong text-primary">
                    {tcid.proportionalDistance.toFixed(3)}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "moi" && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1 text-secondary">
                <span>Target MOI</span>
                <input data-testid="moi-target" type="number" step="0.1" value={moi} onChange={(e) => setMoi(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Cell count</span>
                <input data-testid="moi-cells" type="number" value={cells} onChange={(e) => setCells(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Titer (PFU/mL)</span>
                <input data-testid="moi-titer" type="number" value={titer} onChange={(e) => setTiter(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
              </label>
            </div>
            {"error" in moiRes ? (
              <p className="text-support-red">{moiRes.error}</p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Viral stock volume</div>
                  <div data-testid="moi-vol" className="text-regular-strong text-primary">
                    {moiRes.volumeUl.toFixed(2)} µL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Expected infected cells</div>
                  <div data-testid="moi-pct" className="text-regular-strong text-primary">
                    {moiRes.infectedPct.toFixed(1)}%
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
