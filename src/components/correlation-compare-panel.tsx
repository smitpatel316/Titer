// Correlation Comparison & Attenuation Correction Panel (Roadmap S2-84).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  compareDependentCorrelations,
  compareIndependentCorrelations,
  correctAttenuation,
  parseStrictFinite,
} from "../stats/xy/correlation-compare-suite";

export function CorrelationComparePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"dependent" | "independent" | "attenuation">("dependent");

  // Dependent overlapping correlations
  const [r12Text, setR12Text] = useState("0.80");
  const [r13Text, setR13Text] = useState("0.50");
  const [r23Text, setR23Text] = useState("0.60");
  const [nDepText, setNDepText] = useState("60");

  // Independent correlations
  const [r1Text, setR1Text] = useState("0.75");
  const [n1Text, setN1Text] = useState("50");
  const [r2Text, setR2Text] = useState("0.40");
  const [n2Text, setN2Text] = useState("50");

  // Attenuation correction
  const [rObsText, setRObsText] = useState("0.60");
  const [relXText, setRelXText] = useState("0.64");
  const [relYText, setRelYText] = useState("0.81");

  const depOut = useMemo(() => {
    const r12 = parseStrictFinite(r12Text);
    const r13 = parseStrictFinite(r13Text);
    const r23 = parseStrictFinite(r23Text);
    const n = parseStrictFinite(nDepText);
    if (r12 === null || r13 === null || r23 === null || n === null) {
      return { ok: false as const, error: "All dependent correlation inputs must be valid numbers." };
    }
    return compareDependentCorrelations({ r12, r13, r23, n });
  }, [r12Text, r13Text, r23Text, nDepText]);

  const indOut = useMemo(() => {
    const r1 = parseStrictFinite(r1Text);
    const n1 = parseStrictFinite(n1Text);
    const r2 = parseStrictFinite(r2Text);
    const n2 = parseStrictFinite(n2Text);
    if (r1 === null || n1 === null || r2 === null || n2 === null) {
      return { ok: false as const, error: "All independent correlation inputs must be valid numbers." };
    }
    return compareIndependentCorrelations({ r1, n1, r2, n2 });
  }, [r1Text, n1Text, r2Text, n2Text]);

  const attOut = useMemo(() => {
    const rObs = parseStrictFinite(rObsText);
    const relX = parseStrictFinite(relXText);
    const relY = parseStrictFinite(relYText);
    if (rObs === null || relX === null || relY === null) {
      return { ok: false as const, error: "All attenuation inputs must be valid numbers." };
    }
    return correctAttenuation({ rObs, relX, relY });
  }, [rObsText, relXText, relYText]);

  const activeResult = tab === "dependent" ? depOut : tab === "independent" ? indOut : attOut;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Correlation Comparison &amp; Attenuation Correction
        </h2>
        <div className="flex gap-1" role="tablist" aria-label="Correlation comparison mode">
          {(
            [
              ["dependent", "Dependent (Williams/Steiger)"],
              ["independent", "Independent (Fisher/Zou)"],
              ["attenuation", "Attenuation"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`cc-tab-${id}`}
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
      </div>

      {tab === "dependent" && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>r₁₂</span>
              <input data-testid="cc-r12-input" value={r12Text} onChange={(e) => setR12Text(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>r₁₃</span>
              <input data-testid="cc-r13-input" value={r13Text} onChange={(e) => setR13Text(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>r₂₃</span>
              <input data-testid="cc-r23-input" value={r23Text} onChange={(e) => setR23Text(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>n</span>
              <input data-testid="cc-ndep-input" value={nDepText} onChange={(e) => setNDepText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
          </div>
          {!depOut.ok ? (
            <div role="alert" data-testid="cc-error" className="rounded bg-control p-2 text-support-red">{depOut.error}</div>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Williams&apos; T₂</div>
                <div data-testid="cc-williams-t" className="text-regular-strong text-primary">{depOut.tWilliams.toFixed(3)}</div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Williams p</div>
                <div data-testid="cc-williams-p" className="text-regular-strong text-primary">
                  {depOut.pWilliams < 1e-4 && depOut.pWilliams > 0 ? depOut.pWilliams.toExponential(2) : depOut.pWilliams.toFixed(4)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Steiger&apos;s Z₁*</div>
                <div data-testid="cc-steiger-z" className="text-regular-strong text-primary">{depOut.zSteiger.toFixed(3)}</div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Decision</div>
                <div data-testid="cc-decision" className="text-regular-strong text-primary">
                  {depOut.significant ? "Significant" : "Not significant"}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "independent" && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>r₁</span>
              <input data-testid="cc-r1-input" value={r1Text} onChange={(e) => setR1Text(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>n₁</span>
              <input data-testid="cc-n1-input" value={n1Text} onChange={(e) => setN1Text(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>r₂</span>
              <input data-testid="cc-r2-input" value={r2Text} onChange={(e) => setR2Text(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>n₂</span>
              <input data-testid="cc-n2-input" value={n2Text} onChange={(e) => setN2Text(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
          </div>
          {!indOut.ok ? (
            <div role="alert" data-testid="cc-error" className="rounded bg-control p-2 text-support-red">{indOut.error}</div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Fisher&apos;s z</div>
                <div data-testid="cc-fisher-z" className="text-regular-strong text-primary">{indOut.zStat.toFixed(3)}</div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">p-value</div>
                <div data-testid="cc-fisher-p" className="text-regular-strong text-primary">{indOut.pValue.toFixed(4)}</div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Zou 95% CI</div>
                <div data-testid="cc-zou-ci" className="text-regular-strong text-primary">
                  [{indOut.ciLow.toFixed(3)}, {indOut.ciHigh.toFixed(3)}]
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "attenuation" && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>Observed r</span>
              <input data-testid="cc-robs-input" value={rObsText} onChange={(e) => setRObsText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>Rel(X)</span>
              <input data-testid="cc-relx-input" value={relXText} onChange={(e) => setRelXText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>Rel(Y)</span>
              <input data-testid="cc-rely-input" value={relYText} onChange={(e) => setRelYText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
          </div>
          {!attOut.ok ? (
            <div role="alert" data-testid="cc-error" className="rounded bg-control p-2 text-support-red">{attOut.error}</div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Disattenuated r*</div>
                <div data-testid="cc-rcorr" className="text-regular-strong text-primary">{attOut.rCorrected.toFixed(4)}</div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Attenuation Factor</div>
                <div data-testid="cc-att-factor" className="text-regular-strong text-primary">{attOut.attenuationFactor.toFixed(4)}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTable && (
        <div className="flex justify-end">
          <Button
            variant="accent"
            data-testid="cc-insert-btn"
            onClick={() => onCreateTable?.(activeTable)}
          >
            Insert Table
          </Button>
        </div>
      )}
    </section>
  );
}
