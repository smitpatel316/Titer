// Radioligand Binding, Cheng–Prusoff & Scatchard Dialog (Roadmap D4-48).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeChengPrusoff,
  computeScatchardLinear,
  computeSpecificActivityFmol,
  parseScatchardRows,
  parseStrictFinite,
} from "../lib/radioligand-binding-calc";

// Exact Langmuir curve with Kd = 2 nM, Bmax = 100 fmol, NSB = 2*free
const DEFAULT_SCAT = [
  "free_nM, total_fmol, nsb_fmol",
  "0.5, 21.0, 1.0",
  "1.0, 35.3333, 2.0",
  "2.0, 54.0, 4.0",
  "4.0, 74.6667, 8.0",
  "8.0, 96.0, 16.0",
].join("\n");

export function RadioligandBindingDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"ki" | "dpm" | "scatchard">("ki");
  const [ic50Text, setIc50Text] = useState("30");
  const [ligText, setLigText] = useState("2");
  const [kdText, setKdText] = useState("1");

  const [cpmText, setCpmText] = useState("1110");
  const [effText, setEffText] = useState("50");
  const [saText, setSaText] = useState("50");
  const [volText, setVolText] = useState("100");

  const [scatText, setScatText] = useState(DEFAULT_SCAT);

  const kiRes = useMemo(() => {
    const ic50Nm = parseStrictFinite(ic50Text);
    const radioligandNm = parseStrictFinite(ligText);
    const kdNm = parseStrictFinite(kdText);
    if (ic50Nm === null || radioligandNm === null || kdNm === null) {
      return { ok: false as const, error: "IC50, [L], and Kd are required." };
    }
    return computeChengPrusoff({ ic50Nm, radioligandNm, kdNm });
  }, [ic50Text, ligText, kdText]);

  const dpmRes = useMemo(() => {
    const cpm = parseStrictFinite(cpmText);
    const countingEffPct = parseStrictFinite(effText);
    const specActCiMmol = parseStrictFinite(saText);
    const sampleVolUl = parseStrictFinite(volText);
    if (cpm === null || countingEffPct === null || specActCiMmol === null || sampleVolUl === null) {
      return { ok: false as const, error: "All DPM/specific-activity inputs are required." };
    }
    return computeSpecificActivityFmol({ cpm, countingEffPct, specActCiMmol, sampleVolUl });
  }, [cpmText, effText, saText, volText]);

  const scatRes = useMemo(() => {
    const parsed = parseScatchardRows(scatText);
    if (!parsed.ok) return parsed;
    return computeScatchardLinear(parsed.points);
  }, [scatText]);

  const activeResult = tab === "ki" ? kiRes : tab === "dpm" ? dpmRes : scatRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Radioligand Binding & Cheng–Prusoff Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="rl-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Radioligand calculators">
          {(
            [
              ["ki", "Cheng–Prusoff Ki"],
              ["dpm", "CPM / DPM → fmol"],
              ["scatchard", "Scatchard Kd/Bmax"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`rl-tab-${id}`}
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

        {tab === "ki" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>IC50 (nM)</span>
              <input
                data-testid="rl-ic50"
                value={ic50Text}
                onChange={(e) => setIc50Text(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>[Radioligand] (nM)</span>
              <input
                value={ligText}
                onChange={(e) => setLigText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Kd (nM)</span>
              <input
                value={kdText}
                onChange={(e) => setKdText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "dpm" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>CPM</span>
              <input
                value={cpmText}
                onChange={(e) => setCpmText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Eff (%)</span>
              <input
                value={effText}
                onChange={(e) => setEffText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Spec. Act (Ci/mmol)</span>
              <input
                value={saText}
                onChange={(e) => setSaText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Sample Vol (µL)</span>
              <input
                value={volText}
                onChange={(e) => setVolText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "scatchard" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Rows: free (nM), total bound (fmol), NSB (fmol)</span>
            <textarea
              data-testid="rl-scat-input"
              rows={5}
              value={scatText}
              onChange={(e) => setScatText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
            />
          </label>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="rl-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "ki" && kiRes.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Ki</div>
              <div data-testid="rl-ki" className="text-regular-strong text-primary">
                {kiRes.kiNm.toFixed(2)} nM
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">pKi</div>
              <div data-testid="rl-pki" className="text-regular-strong text-primary">
                {kiRes.pKi.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Shift Factor</div>
              <div className="text-regular-strong text-primary">
                {kiRes.shiftFactor.toFixed(2)}×
              </div>
            </div>
          </div>
        ) : tab === "dpm" && dpmRes.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">DPM</div>
              <div data-testid="rl-dpm" className="text-regular-strong text-primary">
                {dpmRes.dpm.toFixed(0)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Amount</div>
              <div data-testid="rl-fmol" className="text-regular-strong text-primary">
                {dpmRes.fmol.toFixed(1)} fmol
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Concentration</div>
              <div className="text-regular-strong text-primary">
                {dpmRes.concNm.toFixed(3)} nM
              </div>
            </div>
          </div>
        ) : tab === "scatchard" && scatRes.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Kd</div>
              <div data-testid="rl-kd" className="text-regular-strong text-primary">
                {scatRes.kdNm.toFixed(2)} nM
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Bmax</div>
              <div data-testid="rl-bmax" className="text-regular-strong text-primary">
                {scatRes.bmaxFmol.toFixed(1)} fmol
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">R²</div>
              <div className="text-regular-strong text-primary">
                {scatRes.r2.toFixed(4)}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
