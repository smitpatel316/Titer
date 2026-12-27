// Microbiology & Virology Titer Dialog: CFU/mL, Reed-Muench TCID50/mL & MOI (Roadmap D4-18).
// Sweep 179 B2: CFU plate rows and TCID50 dilution rows are real editable
// inputs (previously hardcoded constants exported as if real). The prefilled
// rows are a labelled worked example; Create Titer Table stays disabled
// until the active tab's inputs are edited.
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeCfuTiter,
  computeMoiPlan,
  computeReedMuenchTcid50,
  type CfuPlateInput,
  type ReedMuenchDilution,
} from "../lib/microbiology-titer";

const SAMPLE_CFU_TEXT = [
  "1e-4, 0.1, 185",
  "1e-4, 0.1, 195",
  "1e-5, 0.1, 20",
].join("\n");

const SAMPLE_TCID_TEXT = [
  "-1, 8, 8",
  "-2, 8, 8",
  "-3, 6, 8",
  "-4, 2, 8",
  "-5, 0, 8",
].join("\n");

function parseCfuRows(raw: string): CfuPlateInput[] | { error: string } {
  const lines = raw.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { error: "Enter at least one plate row: dilution factor, volume plated (mL), colonies." };
  const out: CfuPlateInput[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i]!.split(/[\s,;]+/).filter(Boolean).map(Number);
    if (parts.length !== 3 || parts.some((v) => !Number.isFinite(v))) {
      return { error: `Plate row ${i + 1} must be: dilution factor, volume plated (mL), colonies.` };
    }
    out.push({ dilutionFactor: parts[0]!, volumePlatedMl: parts[1]!, colonies: parts[2]! });
  }
  return out;
}

function parseTcidRows(raw: string): ReedMuenchDilution[] | { error: string } {
  const lines = raw.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { error: "Enter dilution rows: log10 dilution, positive wells, total wells." };
  const out: ReedMuenchDilution[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i]!.split(/[\s,;]+/).filter(Boolean).map(Number);
    if (parts.length !== 3 || parts.some((v) => !Number.isFinite(v))) {
      return { error: `Dilution row ${i + 1} must be: log10 dilution, positive wells, total wells.` };
    }
    out.push({ log10Dilution: parts[0]!, positive: parts[1]!, total: parts[2]! });
  }
  return out;
}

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
  const [cfuText, setCfuText] = useState(SAMPLE_CFU_TEXT);
  const [tcidText, setTcidText] = useState(SAMPLE_TCID_TEXT);
  const [inoculumMl, setInoculumMl] = useState("0.1");
  const [moi, setMoi] = useState("0.5");
  const [cells, setCells] = useState("1000000");
  const [titer, setTiter] = useState("100000000");

  const cfuEdited = cfuText !== SAMPLE_CFU_TEXT;
  const tcidEdited = tcidText !== SAMPLE_TCID_TEXT || inoculumMl !== "0.1";
  const activeEdited = tab === "cfu" ? cfuEdited : tab === "tcid" ? tcidEdited : true;

  const cfu = useMemo(() => {
    const rows = parseCfuRows(cfuText);
    return "error" in rows ? rows : computeCfuTiter(rows);
  }, [cfuText]);
  const tcid = useMemo(() => {
    const rows = parseTcidRows(tcidText);
    return "error" in rows ? rows : computeReedMuenchTcid50(rows, Number(inoculumMl));
  }, [tcidText, inoculumMl]);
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
            disabled={!activeEdited}
            onClick={() => onCreateTable(activeTable)}
          >
            Create Titer Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="group" aria-label="Titer method">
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
              aria-pressed={tab === id}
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

        {tab !== "moi" && !activeEdited && (
          <p data-testid="mb-sample-note" className="text-secondary">
            {"Worked example data — edit the rows below to use your own plate/well counts. Export is disabled until edited."}
          </p>
        )}

        {tab === "cfu" && (
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Plates (one per row: dilution factor, volume plated mL, colonies)</span>
              <textarea
                data-testid="mb-cfu-input"
                rows={4}
                value={cfuText}
                onChange={(e) => setCfuText(e.target.value)}
                className="rounded-md border border-separator bg-control p-2 font-mono text-primary"
              />
            </label>
            {"error" in cfu ? (
              <p role="alert" data-testid="mb-cfu-error" className="text-support-red">{cfu.error}</p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded bg-control p-2">
                    <div className="text-secondary">
                      Weighted CFU/mL (countable 30–300 plates only, {cfu.countablePlates} used)
                    </div>
                    <div data-testid="mb-cfu" className="text-regular-strong text-primary">
                      {Number.isFinite(cfu.weightedCfuPerMl)
                        ? cfu.detectionLimitCfuPerMl !== null
                          ? `< ${cfu.detectionLimitCfuPerMl.toExponential(2)} (detection limit)`
                          : cfu.weightedCfuPerMl.toExponential(2)
                        : "— (no countable plates)"}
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
                  <ul role="alert" data-testid="mb-warnings" className="list-disc pl-5 text-support-red">
                    {cfu.warnings.map((w) => <li key={w}>{w}</li>)}
                  </ul>
                )}
              </>
            )}
          </div>
        )}

        {tab === "tcid" && (
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Dilutions (one per row: log10 dilution, positive wells, total wells)</span>
              <textarea
                data-testid="mb-tcid-input"
                rows={5}
                value={tcidText}
                onChange={(e) => setTcidText(e.target.value)}
                className="rounded-md border border-separator bg-control p-2 font-mono text-primary"
              />
            </label>
            <label className="flex w-44 flex-col gap-1 text-secondary">
              <span>Inoculum volume (mL)</span>
              <input data-testid="mb-inoc" type="number" step="0.05" value={inoculumMl} onChange={(e) => setInoculumMl(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
            </label>
            {"error" in tcid ? (
              <p role="alert" data-testid="mb-tcid-error" className="text-support-red">{tcid.error}</p>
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
              <p role="alert" className="text-support-red">{moiRes.error}</p>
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
