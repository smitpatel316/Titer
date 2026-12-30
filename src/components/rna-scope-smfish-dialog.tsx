// RNAscope / smFISH Probe Mix, H-Score & Nyquist Dialog (Roadmap D4-270).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeRnaScopeHScore,
  computeRnaScopeNyquistZ,
  computeRnaScopeProbeMix,
  parseStrictFinite,
} from "../lib/rna-scope-smfish-calc";

type Tab = "rnascope-probe-mix" | "rnascope-hscore" | "rnascope-nyquist-z";

export function RnaScopeSmfishDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("rnascope-probe-mix");
  const [slides, setSlides] = useState("8");
  const [b0, setB0] = useState("10");
  const [b1, setB1] = useState("30");
  const [b2, setB2] = useState("40");
  const [b3, setB3] = useState("15");
  const [b4, setB4] = useState("5");
  const [wl, setWl] = useState("550");
  const [na, setNa] = useState("1.4");

  const mixRes = useMemo(() => {
    const s = parseStrictFinite(slides);
    return s === null
      ? { ok: false as const, error: "Slides must be finite." }
      : computeRnaScopeProbeMix({ slides: s });
  }, [slides]);

  const hsRes = useMemo(() => {
    const vals = [b0, b1, b2, b3, b4].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "All bins must be finite." };
    return computeRnaScopeHScore({
      pctBin0: vals[0]!,
      pctBin1: vals[1]!,
      pctBin2: vals[2]!,
      pctBin3: vals[3]!,
      pctBin4: vals[4]!,
    });
  }, [b0, b1, b2, b3, b4]);

  const nyRes = useMemo(() => {
    const w = parseStrictFinite(wl);
    const a = parseStrictFinite(na);
    return w === null || a === null
      ? { ok: false as const, error: "Wavelength and NA must be finite." }
      : computeRnaScopeNyquistZ({ wavelengthNm: w, na: a });
  }, [wl, na]);

  const active = tab === "rnascope-probe-mix" ? mixRes : tab === "rnascope-hscore" ? hsRes : nyRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="RNAscope / smFISH Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="rns-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="RNAscope modes">
          {(
            [
              ["rnascope-probe-mix", "Probe Mix"],
              ["rnascope-hscore", "ACD H-Score"],
              ["rnascope-nyquist-z", "Nyquist Z"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`rns-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "rnascope-probe-mix" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Slides (100 µL/slide, +10% overage)</span>
            <input data-testid="rns-slides" value={slides} onChange={(e) => setSlides(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {tab === "rnascope-hscore" && (
          <div className="grid grid-cols-5 gap-1.5">
            {([["0", b0, setB0], ["1", b1, setB1], ["2", b2, setB2], ["3", b3, setB3], ["4", b4, setB4]] as const).map(([lbl, val, setVal]) => (
              <label key={lbl} className="flex flex-col gap-1 text-secondary">
                <span>B{lbl}%</span>
                <input value={val} onChange={(e) => setVal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
            ))}
          </div>
        )}
        {tab === "rnascope-nyquist-z" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Wavelength (nm)</span>
              <input value={wl} onChange={(e) => setWl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Objective NA</span>
              <input value={na} onChange={(e) => setNa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="rns-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rns-output">
            {tab === "rnascope-probe-mix" && mixRes.ok && <span>C2={mixRes.c2Ul.toFixed(1)} µL</span>}
            {tab === "rnascope-hscore" && hsRes.ok && <span>H={hsRes.hScore.toFixed(0)}</span>}
            {tab === "rnascope-nyquist-z" && nyRes.ok && <span>Step={nyRes.nyquistStepNm.toFixed(1)} nm</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
