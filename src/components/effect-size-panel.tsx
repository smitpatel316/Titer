// Standardized Effect-Size & NNT/NNH Panel (Roadmap S2-16).
import { useMemo, useState } from "react";
import { Input } from "../ui/controls";
import {
  computeNntFromRates,
  computeTwoGroupEffectSizes,
  type EffectMagnitude,
  type TwoGroupSummaryInput,
} from "../stats/column/effect-sizes";

const MAG_META: Record<EffectMagnitude, { label: string; cls: string }> = {
  negligible: { label: "Negligible", cls: "bg-control text-secondary" },
  small: { label: "Small", cls: "bg-control text-primary" },
  medium: { label: "Medium", cls: "bg-accent/10 text-accent" },
  large: { label: "Large", cls: "bg-accent/15 text-accent" },
};

export function EffectSizePanel({
  initialInput = { n1: 20, mean1: 12, sd1: 2, n2: 20, mean2: 10, sd2: 2 },
}: {
  initialInput?: TwoGroupSummaryInput;
}) {
  const [n1, setN1] = useState(String(initialInput.n1));
  const [m1, setM1] = useState(String(initialInput.mean1));
  const [sd1, setSd1] = useState(String(initialInput.sd1));
  const [n2, setN2] = useState(String(initialInput.n2));
  const [m2, setM2] = useState(String(initialInput.mean2));
  const [sd2, setSd2] = useState(String(initialInput.sd2));
  const [ctrlRate, setCtrlRate] = useState("0.30");
  const [trtRate, setTrtRate] = useState("0.20");

  const result = useMemo(
    () =>
      computeTwoGroupEffectSizes({
        n1: Number(n1),
        mean1: Number(m1),
        sd1: Number(sd1),
        n2: Number(n2),
        mean2: Number(m2),
        sd2: Number(sd2),
      }),
    [n1, m1, sd1, n2, m2, sd2],
  );

  const nntRes = useMemo(
    () => computeNntFromRates(Number(ctrlRate), Number(trtRate)),
    [ctrlRate, trtRate],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Effect-Size & NNT Suite</h2>
        {!("error" in result) && (
          <span
            data-testid="es-magnitude"
            className={`rounded px-2 py-0.5 text-small-strong ${MAG_META[result.magnitude].cls}`}
          >
            {MAG_META[result.magnitude].label}
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 text-small">
        <label className="flex flex-col gap-1"><span className="text-secondary">Treatment n1</span><Input type="number" data-testid="es-n1" value={n1} onChange={(e) => setN1(e.target.value)} /></label>
        <label className="flex flex-col gap-1"><span className="text-secondary">Mean 1</span><Input type="number" data-testid="es-m1" value={m1} onChange={(e) => setM1(e.target.value)} /></label>
        <label className="flex flex-col gap-1"><span className="text-secondary">SD 1</span><Input type="number" data-testid="es-sd1" value={sd1} onChange={(e) => setSd1(e.target.value)} /></label>
        <label className="flex flex-col gap-1"><span className="text-secondary">Control n2</span><Input type="number" data-testid="es-n2" value={n2} onChange={(e) => setN2(e.target.value)} /></label>
        <label className="flex flex-col gap-1"><span className="text-secondary">Mean 2</span><Input type="number" data-testid="es-m2" value={m2} onChange={(e) => setM2(e.target.value)} /></label>
        <label className="flex flex-col gap-1"><span className="text-secondary">SD 2</span><Input type="number" data-testid="es-sd2" value={sd2} onChange={(e) => setSd2(e.target.value)} /></label>
      </div>

      {"error" in result ? (
        <div role="alert" data-testid="es-error" className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red">
          {result.error}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 rounded-md border border-separator bg-control/50 p-2.5 text-small sm:grid-cols-4">
          <div>
            <div className="text-secondary">Cohen&apos;s d</div>
            <div data-testid="es-d" className="font-mono text-primary">{result.cohensD.toFixed(3)}</div>
          </div>
          <div>
            <div className="text-secondary">Hedges&apos; g (95% CI)</div>
            <div className="font-mono text-primary">
              {result.hedgesG.toFixed(3)} [{result.hedgesGCiLow.toFixed(2)}, {result.hedgesGCiHigh.toFixed(2)}]
            </div>
          </div>
          <div>
            <div className="text-secondary">CLES (%)</div>
            <div data-testid="es-cles" className="font-mono text-primary">{result.clesPct.toFixed(1)}%</div>
          </div>
          <div>
            <div className="text-secondary">Glass&apos;s Δ / OR</div>
            <div className="font-mono text-primary">
              {result.glassDelta !== null ? result.glassDelta.toFixed(3) : "—"} / {result.approxOddsRatio.toFixed(2)}
            </div>
          </div>
        </div>
      )}

      <div className="rounded-md border border-separator p-2.5 text-small">
        <div className="mb-1.5 text-small-strong text-primary">NNT / NNH Converter</div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-secondary">
            <span>Control rate</span>
            <Input type="number" step="0.05" className="w-20" value={ctrlRate} onChange={(e) => setCtrlRate(e.target.value)} />
          </label>
          <label className="flex items-center gap-1.5 text-secondary">
            <span>Treatment rate</span>
            <Input type="number" step="0.05" className="w-20" value={trtRate} onChange={(e) => setTrtRate(e.target.value)} />
          </label>
          {"error" in nntRes ? (
            <span className="text-support-red">{nntRes.error}</span>
          ) : (
            <span className="font-mono text-primary">
              {nntRes.label}: {nntRes.nnt !== null ? nntRes.nnt.toFixed(1) : "—"} (ARR {(nntRes.arr * 100).toFixed(1)}%)
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
