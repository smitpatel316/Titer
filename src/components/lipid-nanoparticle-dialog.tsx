// Lipid Nanoparticle (LNP) Formulation Dialog (Roadmap D4-39).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeFourLipidMix,
  computeMicrofluidicMixing,
  computeNpRatio,
  parseStrictFinite,
} from "../lib/lipid-nanoparticle-formulation";

export function LipidNanoparticleDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"np" | "mix" | "microfluidic">("np");
  const [rnaUgText, setRnaUgText] = useState("100");
  const [npText, setNpText] = useState("6");
  const [ionMwText, setIonMwText] = useState("710");
  const [pctIonText, setPctIonText] = useState("50");
  const [pctHelpText, setPctHelpText] = useState("10");
  const [pctCholText, setPctCholText] = useState("38.5");
  const [pctPegText, setPctPegText] = useState("1.5");
  const [stockMmText, setStockMmText] = useState("10");
  const [totalVolText, setTotalVolText] = useState("4");
  const [frrText, setFrrText] = useState("3");
  const [tfrText, setTfrText] = useState("12");

  const npOut = useMemo(() => {
    const rnaMassUg = parseStrictFinite(rnaUgText);
    const npRatio = parseStrictFinite(npText);
    const ionizableMw = parseStrictFinite(ionMwText);
    if (rnaMassUg === null || npRatio === null || ionizableMw === null) {
      return { ok: false as const, error: "RNA mass, N/P ratio, and ionizable MW are required." };
    }
    return computeNpRatio({ rnaMassUg, npRatio, ionizableMw });
  }, [rnaUgText, npText, ionMwText]);

  const mixOut = useMemo(() => {
    if (!npOut.ok) return npOut;
    const molPctIonizable = parseStrictFinite(pctIonText);
    const molPctHelper = parseStrictFinite(pctHelpText);
    const molPctChol = parseStrictFinite(pctCholText);
    const molPctPeg = parseStrictFinite(pctPegText);
    const stockConcMm = parseStrictFinite(stockMmText);
    if (
      molPctIonizable === null ||
      molPctHelper === null ||
      molPctChol === null ||
      molPctPeg === null ||
      stockConcMm === null
    ) {
      return { ok: false as const, error: "All four mol% and stock concentration are required." };
    }
    return computeFourLipidMix({
      ionizableNmol: npOut.ionizableNmol,
      molPctIonizable,
      molPctHelper,
      molPctChol,
      molPctPeg,
      stockConcMm,
    });
  }, [npOut, pctIonText, pctHelpText, pctCholText, pctPegText, stockMmText]);

  const mfOut = useMemo(() => {
    const totalVolMl = parseStrictFinite(totalVolText);
    const frrAqueousToOrganic = parseStrictFinite(frrText);
    const tfrMlMin = parseStrictFinite(tfrText);
    if (totalVolMl === null || frrAqueousToOrganic === null || tfrMlMin === null) {
      return { ok: false as const, error: "Total volume, FRR, and TFR are required." };
    }
    return computeMicrofluidicMixing({ totalVolMl, frrAqueousToOrganic, tfrMlMin });
  }, [totalVolText, frrText, tfrText]);

  const activeResult = tab === "np" ? npOut : tab === "mix" ? mixOut : mfOut;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="LNP Formulation Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="lnp-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="LNP calculators">
          {(
            [
              ["np", "N/P Ratio"],
              ["mix", "4-Lipid Mix"],
              ["microfluidic", "FRR / TFR Mixing"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`lnp-tab-${id}`}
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

        {tab === "np" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>RNA Mass (µg)</span>
              <input
                data-testid="lnp-rna-input"
                value={rnaUgText}
                onChange={(e) => setRnaUgText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target N/P Ratio</span>
              <input
                data-testid="lnp-np-input"
                value={npText}
                onChange={(e) => setNpText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ionizable Lipid MW</span>
              <input
                data-testid="lnp-mw-input"
                value={ionMwText}
                onChange={(e) => setIonMwText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "mix" && (
          <div className="grid grid-cols-5 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ionizable %</span>
              <input
                data-testid="lnp-pct-ion"
                value={pctIonText}
                onChange={(e) => setPctIonText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Helper %</span>
              <input
                data-testid="lnp-pct-help"
                value={pctHelpText}
                onChange={(e) => setPctHelpText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Chol %</span>
              <input
                data-testid="lnp-pct-chol"
                value={pctCholText}
                onChange={(e) => setPctCholText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>PEG %</span>
              <input
                data-testid="lnp-pct-peg"
                value={pctPegText}
                onChange={(e) => setPctPegText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Stock (mM)</span>
              <input
                data-testid="lnp-stock-mm"
                value={stockMmText}
                onChange={(e) => setStockMmText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "microfluidic" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Total Vol (mL)</span>
              <input
                data-testid="lnp-vol-input"
                value={totalVolText}
                onChange={(e) => setTotalVolText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>FRR (Aq : Org)</span>
              <input
                data-testid="lnp-frr-input"
                value={frrText}
                onChange={(e) => setFrrText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>TFR (mL/min)</span>
              <input
                data-testid="lnp-tfr-input"
                value={tfrText}
                onChange={(e) => setTfrText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="lnp-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "np" && npOut.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Ionizable Lipid</div>
              <div data-testid="lnp-ion-nmol" className="text-regular-strong text-primary">
                {npOut.ionizableNmol.toFixed(1)} nmol
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Ionizable Mass</div>
              <div className="text-regular-strong text-primary">
                {npOut.ionizableMassUg.toFixed(1)} µg
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mass Ratio (Lipid:RNA)</div>
              <div className="text-regular-strong text-primary">
                {npOut.lipidToRnaMassRatio.toFixed(2)}:1
              </div>
            </div>
          </div>
        ) : tab === "mix" && mixOut.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Total Lipid</div>
              <div data-testid="lnp-total-nmol" className="text-regular-strong text-primary">
                {mixOut.totalLipidNmol.toFixed(1)} nmol
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Total Stock Volume</div>
              <div data-testid="lnp-total-vol" className="text-regular-strong text-primary">
                {mixOut.totalStockVolUl.toFixed(1)} µL
              </div>
            </div>
          </div>
        ) : tab === "microfluidic" && mfOut.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Aqueous / Organic</div>
              <div data-testid="lnp-aq-org" className="text-regular-strong text-primary">
                {mfOut.aqueousVolMl.toFixed(2)} / {mfOut.organicVolMl.toFixed(2)} mL
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Flow Rates</div>
              <div className="text-regular-strong text-primary">
                {mfOut.aqueousFlowMlMin.toFixed(1)} / {mfOut.organicFlowMlMin.toFixed(1)} mL/min
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Run Time</div>
              <div data-testid="lnp-runtime" className="text-regular-strong text-primary">
                {mfOut.runTimeSec.toFixed(1)} s
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
