// Buffer Ionic Strength, Debye Length & Henderson-Hasselbalch Dialog (Roadmap D4-63).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeHendersonHasselbalch,
  computeIonicStrength,
  computePkaTempShift,
  parseStrictFinite,
} from "../lib/buffer-ionic-strength-calc";

export function BufferIonicStrengthDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"ionic" | "hh" | "temp">("ionic");

  const [nacl, setNacl] = useState("150");
  const [kcl, setKcl] = useState("0");
  const [mgcl2, setMgcl2] = useState("10");
  const [cacl2, setCacl2] = useState("0");
  const [tempI, setTempI] = useState("25");

  const [pH, setPH] = useState("7.4");
  const [pKa, setPKa] = useState("7.4");
  const [totalMm, setTotalMm] = useState("100");
  const [volMl, setVolMl] = useState("500");

  const [pka25, setPka25] = useState("8.06");
  const [dpka, setDpka] = useState("-0.028");
  const [tempP, setTempP] = useState("4");

  const ionicRes = useMemo(() => {
    const vals = [nacl, kcl, mgcl2, cacl2, tempI].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All ionic strength fields are required." };
    }
    const [vn, vk, vm, vc, vt] = vals as number[];
    return computeIonicStrength({ naclMm: vn, kclMm: vk, mgcl2Mm: vm, cacl2Mm: vc, tempC: vt });
  }, [nacl, kcl, mgcl2, cacl2, tempI]);

  const hhRes = useMemo(() => {
    const vals = [pH, pKa, totalMm, volMl].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All Henderson–Hasselbalch fields are required." };
    }
    const [vph, vpka, vt, vv] = vals as number[];
    return computeHendersonHasselbalch({ pH: vph, pKa: vpka, totalMm: vt, volMl: vv });
  }, [pH, pKa, totalMm, volMl]);

  const tempRes = useMemo(() => {
    const vals = [pka25, dpka, tempP].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All pKa temperature shift fields are required." };
    }
    const [vp, vd, vt] = vals as number[];
    return computePkaTempShift({ pka25: vp, dpkaPerC: vd, tempC: vt });
  }, [pka25, dpka, tempP]);

  const activeResult = tab === "ionic" ? ionicRes : tab === "hh" ? hhRes : tempRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Buffer Ionic Strength, Debye Length & pKa(T) Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="buf-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Buffer calculators">
          {(
            [
              ["ionic", "Ionic Strength / Debye"],
              ["hh", "Henderson–Hasselbalch"],
              ["temp", "pKa(T) Shift"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`buf-tab-${id}`}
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

        {tab === "ionic" && (
          <div className="grid grid-cols-5 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>NaCl (mM)</span>
              <input data-testid="buf-nacl" value={nacl} onChange={(e) => setNacl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>KCl (mM)</span>
              <input data-testid="buf-kcl" value={kcl} onChange={(e) => setKcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>MgCl2 (mM)</span>
              <input data-testid="buf-mgcl2" value={mgcl2} onChange={(e) => setMgcl2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>CaCl2 (mM)</span>
              <input data-testid="buf-cacl2" value={cacl2} onChange={(e) => setCacl2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Temp (°C)</span>
              <input data-testid="buf-temp-i" value={tempI} onChange={(e) => setTempI(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "hh" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target pH</span>
              <input data-testid="buf-ph" value={pH} onChange={(e) => setPH(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>pKa</span>
              <input data-testid="buf-pka" value={pKa} onChange={(e) => setPKa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Total (mM)</span>
              <input data-testid="buf-total" value={totalMm} onChange={(e) => setTotalMm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Volume (mL)</span>
              <input data-testid="buf-vol" value={volMl} onChange={(e) => setVolMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "temp" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>pKa (25 °C)</span>
              <input data-testid="buf-pka25" value={pka25} onChange={(e) => setPka25(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>dpKa / dT (per °C)</span>
              <input data-testid="buf-dpka" value={dpka} onChange={(e) => setDpka(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target Temp (°C)</span>
              <input data-testid="buf-temp-p" value={tempP} onChange={(e) => setTempP(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="buf-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "ionic" && ionicRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Ionic Strength (I)</div>
                  <div data-testid="buf-i" className="text-regular-strong text-primary">
                    {ionicRes.ionicStrengthM.toFixed(3)} M
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Debye Length (κ⁻¹)</div>
                  <div data-testid="buf-debye" className="text-regular-strong text-primary">
                    {ionicRes.debyeNm.toFixed(3)} nm
                  </div>
                </div>
              </>
            )}
            {tab === "hh" && hhRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">[A⁻] Base</div>
                  <div data-testid="buf-base" className="text-regular-strong text-primary">
                    {hhRes.baseMm.toFixed(1)} mM
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">[HA] Acid</div>
                  <div data-testid="buf-acid" className="text-regular-strong text-primary">
                    {hhRes.acidMm.toFixed(1)} mM
                  </div>
                </div>
              </>
            )}
            {tab === "temp" && tempRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">pKa(T)</div>
                  <div data-testid="buf-pkat" className="text-regular-strong text-primary">
                    {tempRes.pkaAtT.toFixed(3)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">ΔpKa</div>
                  <div data-testid="buf-delta" className="text-regular-strong text-primary">
                    {tempRes.deltaPka >= 0 ? "+" : ""}
                    {tempRes.deltaPka.toFixed(3)}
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
