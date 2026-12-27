// Bioreactor Growth Kinetics, qP & Oxygen Transfer Dialog (Roadmap D4-32).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBioreactorGrowth,
  computeOxygenTransfer,
  computeSpecificProductivity,
  parseStrictFinite,
} from "../lib/bioprocess-bioreactor";

export function BioprocessBioreactorDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"growth" | "qp" | "otr">("growth");

  // Tab 1: Growth kinetics
  const [vcd0Text, setVcd0Text] = useState("0.5");
  const [vcd1Text, setVcd1Text] = useState("4.0");
  const [dtText, setDtText] = useState("72");

  // Tab 2: Specific productivity (qP)
  const [titerText, setTiterText] = useState("1200");
  const [titer0Text, setTiter0Text] = useState("0");
  const [ivcdText, setIvcdText] = useState("60");
  const [volText, setVolText] = useState("2");
  const [daysText, setDaysText] = useState("12");

  // Tab 3: Oxygen transfer (OUR/OTR)
  const [otrVcdText, setOtrVcdText] = useState("10");
  const [qo2Text, setQo2Text] = useState("0.20");
  const [cstarText, setCstarText] = useState("0.21");
  const [doText, setDoText] = useState("40");
  const [klaText, setKlaText] = useState("25");

  const growthOut = useMemo(() => {
    const vcd0 = parseStrictFinite(vcd0Text);
    const vcd1 = parseStrictFinite(vcd1Text);
    const dtHours = parseStrictFinite(dtText);
    if (vcd0 === null || vcd1 === null || dtHours === null) {
      return { ok: false as const, error: "All growth kinetics inputs must be valid numbers." };
    }
    return computeBioreactorGrowth({ vcd0, vcd1, dtHours });
  }, [vcd0Text, vcd1Text, dtText]);

  const qpOut = useMemo(() => {
    const titerMgPerL = parseStrictFinite(titerText);
    const titer0MgPerL = parseStrictFinite(titer0Text);
    const ivcdMillionCellDayPerMl = parseStrictFinite(ivcdText);
    const volumeL = parseStrictFinite(volText);
    const days = parseStrictFinite(daysText);
    if (
      titerMgPerL === null ||
      titer0MgPerL === null ||
      ivcdMillionCellDayPerMl === null ||
      volumeL === null ||
      days === null
    ) {
      return { ok: false as const, error: "All productivity inputs must be valid numbers." };
    }
    return computeSpecificProductivity({
      titerMgPerL,
      titer0MgPerL,
      ivcdMillionCellDayPerMl,
      volumeL,
      days,
    });
  }, [titerText, titer0Text, ivcdText, volText, daysText]);

  const otrOut = useMemo(() => {
    const vcdMillionPerMl = parseStrictFinite(otrVcdText);
    const qO2PmolPerCellHr = parseStrictFinite(qo2Text);
    const cStarMm = parseStrictFinite(cstarText);
    const doPct = parseStrictFinite(doText);
    const klaPerHr = parseStrictFinite(klaText);
    if (
      vcdMillionPerMl === null ||
      qO2PmolPerCellHr === null ||
      cStarMm === null ||
      doPct === null ||
      klaPerHr === null
    ) {
      return { ok: false as const, error: "All oxygen transfer inputs must be valid numbers." };
    }
    return computeOxygenTransfer({
      vcdMillionPerMl,
      qO2PmolPerCellHr,
      cStarMm,
      doPct,
      klaPerHr,
    });
  }, [otrVcdText, qo2Text, cstarText, doText, klaText]);

  const activeResult = tab === "growth" ? growthOut : tab === "qp" ? qpOut : otrOut;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Bioreactor Growth Kinetics, qP & Oxygen Transfer"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="bio-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Bioreactor calculator">
          {(
            [
              ["growth", "Growth & IVCD"],
              ["qp", "Specific Productivity"],
              ["otr", "Oxygen Transfer (kLa)"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`bio-tab-${id}`}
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

        {tab === "growth" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>VCD₀ (×10⁶/mL)</span>
                <input
                  data-testid="bio-vcd0-input"
                  value={vcd0Text}
                  onChange={(e) => setVcd0Text(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>VCD₁ (×10⁶/mL)</span>
                <input
                  data-testid="bio-vcd1-input"
                  value={vcd1Text}
                  onChange={(e) => setVcd1Text(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Elapsed (h)</span>
                <input
                  data-testid="bio-dt-input"
                  value={dtText}
                  onChange={(e) => setDtText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
            </div>
            {!growthOut.ok ? (
              <div role="alert" data-testid="bio-error" className="rounded bg-control p-2 text-support-red">
                {growthOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Doubling Time</div>
                  <div data-testid="bio-td" className="text-regular-strong text-primary">
                    {growthOut.doublingTimeHr !== null ? `${growthOut.doublingTimeHr.toFixed(2)} h` : "—"}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Doublings</div>
                  <div data-testid="bio-doublings" className="text-regular-strong text-primary">
                    {growthOut.doublings.toFixed(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">IVCD (Log-Mean)</div>
                  <div data-testid="bio-ivcd" className="text-regular-strong text-primary">
                    {growthOut.ivcdLogMean.toFixed(2)}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "qp" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Titer₁ (mg/L)</span>
                <input
                  data-testid="bio-titer-input"
                  value={titerText}
                  onChange={(e) => setTiterText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Titer₀ (mg/L)</span>
                <input
                  data-testid="bio-titer0-input"
                  value={titer0Text}
                  onChange={(e) => setTiter0Text(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>IVCD</span>
                <input
                  data-testid="bio-ivcd-input"
                  value={ivcdText}
                  onChange={(e) => setIvcdText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Vol (L)</span>
                <input
                  data-testid="bio-vol-input"
                  value={volText}
                  onChange={(e) => setVolText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Days</span>
                <input
                  data-testid="bio-days-input"
                  value={daysText}
                  onChange={(e) => setDaysText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
            </div>
            {!qpOut.ok ? (
              <div role="alert" data-testid="bio-error" className="rounded bg-control p-2 text-support-red">
                {qpOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Specific qP</div>
                  <div data-testid="bio-qp" className="text-regular-strong text-primary">
                    {qpOut.qpPgPerCellDay.toFixed(2)} pcd
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Volumetric Prod.</div>
                  <div data-testid="bio-volprod" className="text-regular-strong text-primary">
                    {qpOut.volumetricMgPerLDay.toFixed(2)} mg/L/d
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Harvest Mass</div>
                  <div data-testid="bio-harvest" className="text-regular-strong text-primary">
                    {qpOut.totalHarvestGrams.toFixed(3)} g
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "otr" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>VCD (×10⁶/mL)</span>
                <input
                  data-testid="bio-otr-vcd-input"
                  value={otrVcdText}
                  onChange={(e) => setOtrVcdText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>qO₂ (pmol/c·h)</span>
                <input
                  data-testid="bio-qo2-input"
                  value={qo2Text}
                  onChange={(e) => setQo2Text(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>C* (mM)</span>
                <input
                  data-testid="bio-cstar-input"
                  value={cstarText}
                  onChange={(e) => setCstarText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>DO (%)</span>
                <input
                  data-testid="bio-do-input"
                  value={doText}
                  onChange={(e) => setDoText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>kLa (/h)</span>
                <input
                  data-testid="bio-kla-input"
                  value={klaText}
                  onChange={(e) => setKlaText(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
                />
              </label>
            </div>
            {!otrOut.ok ? (
              <div role="alert" data-testid="bio-error" className="rounded bg-control p-2 text-support-red">
                {otrOut.error}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">OUR</div>
                  <div data-testid="bio-our" className="text-regular-strong text-primary">
                    {otrOut.ourMmPerHr.toFixed(2)} mmol/L/h
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">OTR</div>
                  <div data-testid="bio-otr" className="text-regular-strong text-primary">
                    {otrOut.otrMmPerHr.toFixed(2)} mmol/L/h
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Min kLa</div>
                  <div data-testid="bio-min-kla" className="text-regular-strong text-primary">
                    {otrOut.minKlaPerHr.toFixed(2)} /h
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Status</div>
                  <div data-testid="bio-status" className="text-regular-strong text-primary">
                    {otrOut.sufficient ? "Sufficient" : "Oxygen-Limited"}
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
