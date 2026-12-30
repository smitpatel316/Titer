// Confocal IF Airy Pinhole, Nyquist Sampling & Manders Dialog (Roadmap D4-230).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAiryPinholeUm,
  computeMandersOverlap,
  computeNyquistPixelNm,
  parseStrictFinite,
} from "../lib/immunofluorescence-coloc-calc";

type Tab = "airy-pinhole-um" | "nyquist-pixel-nm" | "manders-overlap";

export function ImmunofluorescenceColocDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("airy-pinhole-um");
  const [wl, setWl] = useState("520");
  const [na, setNa] = useState("1.4");
  const [coloc1, setColoc1] = useState("80");

  const apRes = useMemo(() => {
    const w = parseStrictFinite(wl);
    const n = parseStrictFinite(na);
    return w === null || n === null
      ? { ok: false as const, error: "Wavelength and NA must be finite." }
      : computeAiryPinholeUm({ wavelengthEmNm: w, na: n });
  }, [wl, na]);

  const nyRes = useMemo(() => {
    const w = parseStrictFinite(wl);
    const n = parseStrictFinite(na);
    return w === null || n === null
      ? { ok: false as const, error: "Wavelength and NA must be finite." }
      : computeNyquistPixelNm({ wavelengthEmNm: w, na: n });
  }, [wl, na]);

  const moRes = useMemo(() => {
    const c = parseStrictFinite(coloc1);
    return c === null
      ? { ok: false as const, error: "Colocalized intensity must be finite." }
      : computeMandersOverlap({ sumCh1Coloc: c, sumCh1Total: 100, sumCh2Coloc: 60, sumCh2Total: 120 });
  }, [coloc1]);

  const active = tab === "airy-pinhole-um" ? apRes : tab === "nyquist-pixel-nm" ? nyRes : moRes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Confocal IF Pinhole, Nyquist & Manders"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && active.ok ? (
          <Button variant="accent" data-testid="ifcol-insert-btn" onClick={() => onCreateTable(active.tableData)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="IF confocal calculators">
          {(
            [
              ["airy-pinhole-um", "Airy Pinhole"],
              ["nyquist-pixel-nm", "Nyquist Pixel"],
              ["manders-overlap", "Manders M1/M2"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`ifcol-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {(tab === "airy-pinhole-um" || tab === "nyquist-pixel-nm") && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Emission λ (nm)</span>
              <input data-testid="ifcol-wl" value={wl} onChange={(e) => setWl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Objective NA</span>
              <input value={na} onChange={(e) => setNa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}
        {tab === "manders-overlap" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Ch1 Colocalized Sum (Total = 100)</span>
            <input value={coloc1} onChange={(e) => setColoc1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="ifcol-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ifcol-output">
            {tab === "airy-pinhole-um" && apRes.ok && <span>1AU={apRes.airyDiameterObjectNm.toFixed(0)} nm</span>}
            {tab === "nyquist-pixel-nm" && nyRes.ok && <span>Pixel={nyRes.nyquistPixelNm.toFixed(1)} nm</span>}
            {tab === "manders-overlap" && moRes.ok && <span>M1={moRes.m1.toFixed(2)} · M2={moRes.m2.toFixed(2)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
