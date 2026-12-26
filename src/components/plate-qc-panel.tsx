// Interactive Microplate HTS / ELISA QC Panel (Roadmap D4-2c).
import { useMemo, useState } from "react";
import { computePlateQc, type PlateQcGrade, type PlateQcInput } from "../lib/plate-qc";

const GRADE_META: Record<PlateQcGrade, { label: string; cls: string }> = {
  excellent: { label: "Excellent assay (Z' >= 0.5)", cls: "bg-accent/15 text-accent" },
  marginal: { label: "Marginal assay (0 <= Z' < 0.5)", cls: "bg-control text-primary" },
  unusable: { label: "Unusable assay (Z' < 0)", cls: "bg-support-red/15 text-support-red" },
};

function parseControlList(raw: string): number[] {
  return raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number)
    .filter(Number.isFinite);
}

const fmt = (v: number | null, digits = 3): string =>
  v === null ? "—" : Number.isFinite(v) ? v.toFixed(digits) : String(v);

export function PlateQcPanel({ input }: { input?: PlateQcInput }) {
  const [posText, setPosText] = useState(
    (input?.positiveControls ?? [980, 1010, 995, 1020]).join(", "),
  );
  const [negText, setNegText] = useState(
    (input?.negativeControls ?? [48, 52, 50, 54]).join(", "),
  );

  const result = useMemo(
    () =>
      computePlateQc({
        positiveControls: parseControlList(posText),
        negativeControls: parseControlList(negText),
        edgeValues: input?.edgeValues,
        interiorValues: input?.interiorValues,
      }),
    [posText, negText, input?.edgeValues, input?.interiorValues],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Microplate Assay QC</h2>
        {"error" in result ? (
          <span
            data-testid="plate-qc-grade"
            className="rounded bg-support-red/15 px-2 py-0.5 text-small-strong text-support-red"
          >
            Invalid controls
          </span>
        ) : (
          <span
            data-testid="plate-qc-grade"
            className={`rounded px-2 py-0.5 text-small-strong ${GRADE_META[result.grade].cls}`}
          >
            {GRADE_META[result.grade].label}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-small">
          <span className="text-secondary">Positive controls (comma or newline separated)</span>
          <textarea
            data-testid="plate-qc-pos"
            rows={2}
            value={posText}
            onChange={(e) => setPosText(e.target.value)}
            className="rounded-md border border-separator bg-control p-2 font-mono text-small text-primary outline-none focus:ring-2 focus:ring-accent"
          />
        </label>
        <label className="flex flex-col gap-1 text-small">
          <span className="text-secondary">Negative controls (comma or newline separated)</span>
          <textarea
            data-testid="plate-qc-neg"
            rows={2}
            value={negText}
            onChange={(e) => setNegText(e.target.value)}
            className="rounded-md border border-separator bg-control p-2 font-mono text-small text-primary outline-none focus:ring-2 focus:ring-accent"
          />
        </label>
      </div>

      {"error" in result ? (
        <div
          role="alert"
          data-testid="plate-qc-error"
          className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
        >
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 rounded-md border border-separator bg-control/50 p-2.5 text-small sm:grid-cols-4">
            <div>
              <div className="text-secondary">Z&apos;-factor</div>
              <div data-testid="plate-qc-zprime" className="font-mono text-primary">
                {fmt(result.zPrime, 4)}
              </div>
            </div>
            <div>
              <div className="text-secondary">SSMD</div>
              <div className="font-mono text-primary">{fmt(result.ssmd, 3)}</div>
            </div>
            <div>
              <div className="text-secondary">S/B</div>
              <div className="font-mono text-primary">{fmt(result.signalToBackground, 2)}</div>
            </div>
            <div>
              <div className="text-secondary">S/N</div>
              <div className="font-mono text-primary">{fmt(result.signalToNoise, 2)}</div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-md border border-separator">
            <table className="w-full border-collapse text-left text-small">
              <thead className="bg-control text-secondary">
                <tr>
                  <th className="px-2 py-1">Control</th>
                  <th className="px-2 py-1">n</th>
                  <th className="px-2 py-1">Mean</th>
                  <th className="px-2 py-1">SD</th>
                  <th className="px-2 py-1">%CV</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                <tr className="border-t border-separator">
                  <td className="px-2 py-1 font-sans text-primary">Positive</td>
                  <td className="px-2 py-1 text-primary">{result.nPos}</td>
                  <td className="px-2 py-1 text-primary">{fmt(result.meanPos, 2)}</td>
                  <td className="px-2 py-1 text-primary">{fmt(result.sdPos, 2)}</td>
                  <td className="px-2 py-1 text-primary">{fmt(result.cvPosPct, 2)}%</td>
                </tr>
                <tr className="border-t border-separator">
                  <td className="px-2 py-1 font-sans text-primary">Negative</td>
                  <td className="px-2 py-1 text-primary">{result.nNeg}</td>
                  <td className="px-2 py-1 text-primary">{fmt(result.meanNeg, 2)}</td>
                  <td className="px-2 py-1 text-primary">{fmt(result.sdNeg, 2)}</td>
                  <td className="px-2 py-1 text-primary">{fmt(result.cvNegPct, 2)}%</td>
                </tr>
              </tbody>
            </table>
          </div>

          {result.edgeDriftPct !== null && (
            <p data-testid="plate-qc-edge" className="text-small text-secondary">
              Edge vs interior drift: <span className="font-mono text-primary">{result.edgeDriftPct.toFixed(1)}%</span>
            </p>
          )}

          {result.warnings.length > 0 && (
            <ul
              role="alert"
              data-testid="plate-qc-warnings"
              className="list-disc rounded-md border border-support-red/40 bg-support-red/10 py-2 pr-3 pl-6 text-small text-support-red"
            >
              {result.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
