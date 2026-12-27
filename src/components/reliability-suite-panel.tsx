// Internal Consistency & Inter-Rater Reliability Suite Panel (Roadmap S2-32).
import { useId, useMemo, useState } from "react";
import {
  computeCronbachAlpha,
  computeFleissKappa,
} from "../stats/column/reliability-suite";

function parseMatrix(raw: string): number[][] | { error: string } {
  const lines = raw.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { error: "Enter matrix rows separated by newlines." };
  const mat: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i]!.split(/[\s,;]+/).filter(Boolean);
    const row: number[] = [];
    for (const tok of tokens) {
      if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(tok)) {
        return { error: `Row ${i + 1} has invalid numeric token "${tok}".` };
      }
      const n = Number(tok);
      if (!Number.isFinite(n)) {
        return { error: `Row ${i + 1} has invalid numeric token "${tok}".` };
      }
      row.push(n);
    }
    mat.push(row);
  }
  return mat;
}

const DEFAULT_ALPHA_MATRIX = [
  "5, 5, 4, 5",
  "4, 4, 4, 5",
  "2, 2, 1, 2",
  "3, 3, 2, 3",
  "5, 4, 5, 5",
  "1, 2, 1, 1",
].join("\n");

const DEFAULT_FLEISS_MATRIX = [
  "4, 0, 0",
  "0, 4, 0",
  "0, 0, 4",
  "3, 1, 0",
  "0, 3, 1",
  "4, 0, 0",
].join("\n");

export function ReliabilitySuitePanel() {
  const uid = useId().replace(/:/g, "");
  const [tab, setTab] = useState<"alpha" | "fleiss">("alpha");
  const [alphaText, setAlphaText] = useState(DEFAULT_ALPHA_MATRIX);
  const [fleissText, setFleissText] = useState(DEFAULT_FLEISS_MATRIX);

  const cronbach = useMemo(() => {
    const m = parseMatrix(alphaText);
    if ("error" in m) return m;
    return computeCronbachAlpha(m);
  }, [alphaText]);

  // warnings[] arrives with the sibling reliability-suite type change;
  // optional access keeps this compiling before and after that lands.
  const cronbachWarnings =
    "error" in cronbach
      ? undefined
      : (cronbach as { warnings?: string[] }).warnings;

  const fleiss = useMemo(() => {
    const m = parseMatrix(fleissText);
    if ("error" in m) return m;
    return computeFleissKappa(m);
  }, [fleissText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Reliability Suite (Cronbach&apos;s α &amp; Fleiss&apos; κ)
        </h2>
        <div className="flex gap-1" role="tablist" aria-label="Reliability metric">
          {(
            [
              ["alpha", "Cronbach's α"],
              ["fleiss", "Fleiss' κ"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`${uid}-tab-${id}`}
              aria-controls={`${uid}-panel-${id}`}
              aria-selected={tab === id}
              data-testid={`rel-tab-${id}`}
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

      {tab === "alpha" ? (
        <div role="tabpanel" id={`${uid}-panel-alpha`} aria-labelledby={`${uid}-tab-alpha`} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-secondary">
            <span>Subjects × Items score matrix</span>
            <textarea
              data-testid="rel-alpha-input"
              rows={5}
              value={alphaText}
              onChange={(e) => setAlphaText(e.target.value)}
              className="rounded-md border border-separator bg-control p-2 font-mono text-primary"
            />
          </label>
          {"error" in cronbach ? (
            <p data-testid="rel-error" role="alert" className="text-support-red">
              {cronbach.error}
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Cronbach&apos;s α</div>
                  <div data-testid="rel-alpha-val" className="text-regular-strong text-primary">
                    {cronbach.rawAlpha.toFixed(3)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Feldt 95% CI</div>
                  <div className="text-regular-strong text-primary">
                    [{cronbach.ciLow.toFixed(2)}, {cronbach.ciHigh.toFixed(2)}]
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Mean inter-item r</div>
                  <div className="text-regular-strong text-primary">
                    {cronbach.meanInterItemR !== null ? cronbach.meanInterItemR.toFixed(3) : "—"}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Standardized α</div>
                  <div data-testid="rel-std-alpha" className="text-regular-strong text-primary">
                    {cronbach.standardizedAlpha !== null ? cronbach.standardizedAlpha.toFixed(3) : "—"}
                  </div>
                </div>
              </div>
              <p data-testid="rel-summary" className="text-secondary">
                {cronbach.summary}
              </p>
              {cronbachWarnings && cronbachWarnings.length > 0 ? (
                <ul data-testid="rel-warnings" className="list-disc pl-5 text-secondary">
                  {cronbachWarnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              ) : null}
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-separator text-secondary">
                    <th scope="col" className="py-1">Item</th>
                    <th scope="col" className="py-1">Mean</th>
                    <th scope="col" className="py-1">SD</th>
                    <th scope="col" className="py-1">Corrected r</th>
                    <th scope="col" className="py-1">α if deleted</th>
                  </tr>
                </thead>
                <tbody>
                  {cronbach.items.map((it) => (
                    <tr key={it.name} className="border-b border-separator/50">
                      <td className="py-1 text-primary">{it.name}</td>
                      <td className="py-1">{it.mean.toFixed(2)}</td>
                      <td className="py-1">{it.sd.toFixed(2)}</td>
                      <td className="py-1">
                        {it.correctedItemTotalR !== null ? it.correctedItemTotalR.toFixed(3) : "—"}
                      </td>
                      <td className="py-1" data-testid="rel-alpha-if-deleted">
                        {it.alphaIfDeleted !== null ? it.alphaIfDeleted.toFixed(3) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div role="tabpanel" id={`${uid}-panel-fleiss`} aria-labelledby={`${uid}-tab-fleiss`} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-secondary">
            <span>Subjects × Categories rater counts matrix</span>
            <textarea
              data-testid="rel-fleiss-input"
              rows={5}
              value={fleissText}
              onChange={(e) => setFleissText(e.target.value)}
              className="rounded-md border border-separator bg-control p-2 font-mono text-primary"
            />
          </label>
          {"error" in fleiss ? (
            <p data-testid="rel-error" role="alert" className="text-support-red">
              {fleiss.error}
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Fleiss&apos; κ</div>
                  <div data-testid="rel-kappa-val" className="text-regular-strong text-primary">
                    {fleiss.kappa.toFixed(3)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Tier</div>
                  <div data-testid="rel-tier" className="text-regular-strong text-primary">
                    {fleiss.tier}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">p-value</div>
                  <div className="text-regular-strong text-primary">
                    {fleiss.pValue < 0.0001 ? "< 0.0001" : fleiss.pValue.toFixed(4)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">95% CI</div>
                  <div data-testid="rel-kappa-ci" className="text-regular-strong text-primary">
                    [{Math.max(-1, fleiss.ciLow).toFixed(2)}, {Math.min(1, fleiss.ciHigh).toFixed(2)}]
                  </div>
                </div>
              </div>
              <p data-testid="rel-summary" className="text-secondary">
                {fleiss.summary}
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
