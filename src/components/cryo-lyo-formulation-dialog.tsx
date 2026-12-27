// Cryopreservation & Lyophilization Formulation Dialog (Roadmap D4-46).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCryoFreezeMix,
  computeLyoCake,
  computePostThawRecovery,
  parseStrictFinite,
} from "../lib/cryo-lyo-formulation";

export function CryoLyoFormulationDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"cryo" | "lyo" | "thaw">("cryo");
  const [suspMlText, setSuspMlText] = useState("10");
  const [finalDmsoText, setFinalDmsoText] = useState("10");
  const [stockDmsoText, setStockDmsoText] = useState("100");

  const [fillMlText, setFillMlText] = useState("2");
  const [solidsText, setSolidsText] = useState("5");
  const [diamMmText, setDiamMmText] = useState("16");
  const [reconConcText, setReconConcText] = useState("50");

  const [frozenText, setFrozenText] = useState("1e7");
  const [recovText, setRecovText] = useState("8.5e6");
  const [viabText, setViabText] = useState("90");

  const cryoRes = useMemo(() => {
    const cellSuspensionMl = parseStrictFinite(suspMlText);
    const targetFinalDmsoPct = parseStrictFinite(finalDmsoText);
    const stockDmsoPct = parseStrictFinite(stockDmsoText);
    if (cellSuspensionMl === null || targetFinalDmsoPct === null || stockDmsoPct === null) {
      return { ok: false as const, error: "All cryo mix inputs are required." };
    }
    return computeCryoFreezeMix({ cellSuspensionMl, targetFinalDmsoPct, stockDmsoPct });
  }, [suspMlText, finalDmsoText, stockDmsoText]);

  const lyoRes = useMemo(() => {
    const fillVolMl = parseStrictFinite(fillMlText);
    const totalSolidsPctWv = parseStrictFinite(solidsText);
    const vialInnerDiamMm = parseStrictFinite(diamMmText);
    const targetReconConcMgMl = parseStrictFinite(reconConcText);
    if (
      fillVolMl === null ||
      totalSolidsPctWv === null ||
      vialInnerDiamMm === null ||
      targetReconConcMgMl === null
    ) {
      return { ok: false as const, error: "All lyophilization cake inputs are required." };
    }
    return computeLyoCake({ fillVolMl, totalSolidsPctWv, vialInnerDiamMm, targetReconConcMgMl });
  }, [fillMlText, solidsText, diamMmText, reconConcText]);

  const thawRes = useMemo(() => {
    const cellsFrozen = parseStrictFinite(frozenText);
    const cellsRecovered = parseStrictFinite(recovText);
    const viabilityPct = parseStrictFinite(viabText);
    if (cellsFrozen === null || cellsRecovered === null || viabilityPct === null) {
      return { ok: false as const, error: "All post-thaw recovery inputs are required." };
    }
    return computePostThawRecovery({ cellsFrozen, cellsRecovered, viabilityPct });
  }, [frozenText, recovText, viabText]);

  const activeResult = tab === "cryo" ? cryoRes : tab === "lyo" ? lyoRes : thawRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Cryopreservation & Lyophilization Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="cl-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Cryo/Lyo calculators">
          {(
            [
              ["cryo", "2× DMSO Freeze Mix"],
              ["lyo", "Lyo Cake Geometry"],
              ["thaw", "Post-Thaw Yield"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`cl-tab-${id}`}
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

        {tab === "cryo" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Cell Suspension (mL)</span>
              <input
                data-testid="cl-susp-ml"
                value={suspMlText}
                onChange={(e) => setSuspMlText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target Final DMSO (%)</span>
              <input
                data-testid="cl-final-dmso"
                value={finalDmsoText}
                onChange={(e) => setFinalDmsoText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>DMSO Stock (%)</span>
              <input
                value={stockDmsoText}
                onChange={(e) => setStockDmsoText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "lyo" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Fill Vol (mL)</span>
              <input
                value={fillMlText}
                onChange={(e) => setFillMlText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Solids (% w/v)</span>
              <input
                value={solidsText}
                onChange={(e) => setSolidsText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Vial ID (mm)</span>
              <input
                value={diamMmText}
                onChange={(e) => setDiamMmText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Recon Conc (mg/mL)</span>
              <input
                value={reconConcText}
                onChange={(e) => setReconConcText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "thaw" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Cells Frozen</span>
              <input
                value={frozenText}
                onChange={(e) => setFrozenText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Cells Recovered</span>
              <input
                value={recovText}
                onChange={(e) => setRecovText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Viability (%)</span>
              <input
                value={viabText}
                onChange={(e) => setViabText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="cl-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "cryo" && cryoRes.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">DMSO Stock Vol</div>
              <div data-testid="cl-dmso-vol" className="text-regular-strong text-primary">
                {cryoRes.dmsoStockVolMl.toFixed(2)} mL
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Base Media Vol</div>
              <div className="text-regular-strong text-primary">
                {cryoRes.baseMediaVolMl.toFixed(2)} mL
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Final Volume</div>
              <div className="text-regular-strong text-primary">
                {cryoRes.finalTotalVolMl.toFixed(1)} mL
              </div>
            </div>
          </div>
        ) : tab === "lyo" && lyoRes.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Total Dry Solids</div>
              <div data-testid="cl-solids" className="text-regular-strong text-primary">
                {lyoRes.totalSolidsMg.toFixed(1)} mg
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Cake Height</div>
              <div className="text-regular-strong text-primary">
                {lyoRes.cakeHeightMm.toFixed(2)} mm
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Recon Volume</div>
              <div className="text-regular-strong text-primary">
                {lyoRes.reconVolMl.toFixed(2)} mL
              </div>
            </div>
          </div>
        ) : tab === "thaw" && thawRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Viable Yield</div>
              <div data-testid="cl-yield" className="text-regular-strong text-primary">
                {thawRes.viableYieldPct.toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Gross Recovery</div>
              <div className="text-regular-strong text-primary">
                {thawRes.grossRecoveryPct.toFixed(1)}%
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
