// Radioisotope Decay, Unit Converter & Specific Activity Dialog (Roadmap D4-21).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  ISOTOPE_PRESETS,
  computeIsotopeDecay,
  computeSpecificActivity,
  convertRadioactivity,
  type ActivityUnit,
} from "../lib/radioisotope-decay";

const P32_HOURS = "342.432";

export function RadioisotopeDecayDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"decay" | "conv" | "sa">("decay");
  const [halfLife, setHalfLife] = useState(P32_HOURS);
  const [a0, setA0] = useState("10.0");
  const [elapsed, setElapsed] = useState(P32_HOURS);

  const [convVal, setConvVal] = useState("1");
  const [convUnit, setConvUnit] = useState<ActivityUnit>("mCi");

  const [stockConc, setStockConc] = useState("1.0");
  const [specAct, setSpecAct] = useState("50");
  const [decayFrac, setDecayFrac] = useState("1.0");

  const decay = useMemo(
    () =>
      computeIsotopeDecay({
        initialActivity: Number(a0),
        elapsedHours: Number(elapsed),
        halfLifeHours: Number(halfLife),
        unit: "mCi",
      }),
    [a0, elapsed, halfLife],
  );

  const conv = useMemo(() => convertRadioactivity(Number(convVal), convUnit), [convVal, convUnit]);

  const sa = useMemo(
    () =>
      computeSpecificActivity({
        stockActivityConcMciPerMl: Number(stockConc),
        specificActivityCiPerMmol: Number(specAct),
        decayFraction: Number(decayFrac),
      }),
    [stockConc, specAct, decayFrac],
  );

  const activeTable =
    tab === "decay" && !("error" in decay)
      ? decay.table
      : tab === "conv" && !("error" in conv)
        ? conv.table
        : tab === "sa" && !("error" in sa)
          ? sa.table
          : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Radioisotope Decay, Activity & Specific Activity Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="rd-create-table"
            onClick={() => onCreateTable(activeTable)}
          >
            Create Decay Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Radioactivity calculator">
          {(
            [
              ["decay", "Decay Calculator"],
              ["conv", "Unit Converter"],
              ["sa", "Specific Activity"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`rd-tab-${id}`}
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

        {tab === "decay" && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Isotope Preset</span>
                <select
                  value={halfLife}
                  onChange={(e) => setHalfLife(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                >
                  {ISOTOPE_PRESETS.map((p) => (
                    <option key={p.id} value={String(p.halfLifeHours)}>
                      {p.symbol} ({p.displayHalfLife})
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Half-life (h)</span>
                <input value={halfLife} onChange={(e) => setHalfLife(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Initial A0 (mCi)</span>
                <input value={a0} onChange={(e) => setA0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Elapsed (h)</span>
                <input value={elapsed} onChange={(e) => setElapsed(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
            </div>
            {"error" in decay ? (
              <div role="alert" className="rounded bg-control p-2 text-support-red">{decay.error}</div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Current Activity</div>
                  <div data-testid="rd-now" className="text-regular-strong text-primary">
                    {decay.activityNow.toFixed(2)} {decay.unit}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Remaining</div>
                  <div data-testid="rd-pct" className="text-regular-strong text-primary">
                    {decay.remainingPct.toFixed(1)}%
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "conv" && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Value</span>
                <input value={convVal} onChange={(e) => setConvVal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>From Unit</span>
                <select
                  value={convUnit}
                  onChange={(e) => setConvUnit(e.target.value as ActivityUnit)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                >
                  {(["Bq", "kBq", "MBq", "GBq", "uCi", "mCi", "Ci", "dpm"] as const).map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </label>
            </div>
            {"error" in conv ? (
              <div role="alert" className="rounded bg-control p-2 text-support-red">{conv.error}</div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">SI (MBq)</div>
                  <div data-testid="rd-mbq" className="text-regular-strong text-primary">
                    {conv.conversions.MBq.toFixed(2)} MBq
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">dpm</div>
                  <div className="text-regular-strong text-primary">
                    {conv.conversions.dpm.toExponential(2)} dpm
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "sa" && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Stock (mCi/mL)</span>
                <input value={stockConc} onChange={(e) => setStockConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>SA (Ci/mmol)</span>
                <input value={specAct} onChange={(e) => setSpecAct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Decay Fraction</span>
                <input value={decayFrac} onChange={(e) => setDecayFrac(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
            </div>
            {"error" in sa ? (
              <div role="alert" className="rounded bg-control p-2 text-support-red">{sa.error}</div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Total Ligand Molarity</div>
                  <div data-testid="rd-molar" className="text-regular-strong text-primary">
                    {sa.totalMolarityMicroMolar.toFixed(2)} µM
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Effective SA (SI)</div>
                  <div className="text-regular-strong text-primary">
                    {sa.effectiveSpecificActivityGbqPerUmol.toFixed(2)} GBq/µmol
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
