// Nonparametric Two-Group & Paired Rank Suite Panel (Roadmap S2-30).
import { useId, useMemo, useState } from "react";
import {
  runMannWhitneySuite,
  runWilcoxonSignedRank,
} from "../stats/column/nonparam-rank-suite";

function parseStrictList(raw: string): number[] | { error: string } {
  const tokens = raw.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
  const out: number[] = [];
  for (const tok of tokens) {
    if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(tok)) return { error: `Invalid numeric token "${tok}".` };
    const n = Number(tok);
    if (!Number.isFinite(n)) return { error: `Invalid numeric token "${tok}".` };
    out.push(n);
  }
  return out;
}

export function NonparamRankPanel() {
  const uid = useId().replace(/:/g, "");
  const [tab, setTab] = useState<"mw" | "wilcoxon">("mw");
  const [aText, setAText] = useState("10, 12, 11, 13, 12, 14");
  const [bText, setBText] = useState("2, 3, 4, 2, 5, 3");

  const mw = useMemo(() => {
    const a = parseStrictList(aText);
    if ("error" in a) return a;
    const b = parseStrictList(bText);
    if ("error" in b) return b;
    return runMannWhitneySuite(a, b);
  }, [aText, bText]);

  const wx = useMemo(() => {
    const a = parseStrictList(aText);
    if ("error" in a) return a;
    const b = parseStrictList(bText);
    if ("error" in b) return b;
    return runWilcoxonSignedRank(a, b);
  }, [aText, bText]);

  // pValueMethod arrives with the sibling nonparam type change; optional
  // access keeps this compiling before and after that lands.
  const mwPValueMethod =
    "error" in mw ? undefined : (mw as { pValueMethod?: string }).pValueMethod;
  const wxPValueMethod =
    "error" in wx ? undefined : (wx as { pValueMethod?: string }).pValueMethod;

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Nonparametric Rank Suite (Hodges-Lehmann)
        </h2>
        <div className="flex gap-1" role="tablist" aria-label="Rank test">
          {(
            [
              ["mw", "Mann-Whitney U"],
              ["wilcoxon", "Wilcoxon Signed-Rank"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`${uid}-tab-${id}`}
              aria-controls={`${uid}-panel-${id}`}
              aria-selected={tab === id}
              data-testid={`nr-tab-${id}`}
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

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>{tab === "mw" ? "Group A" : "Before"}</span>
          <input
            data-testid="nr-a"
            value={aText}
            onChange={(e) => setAText(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>{tab === "mw" ? "Group B" : "After"}</span>
          <input
            data-testid="nr-b"
            value={bText}
            onChange={(e) => setBText(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
      </div>

      <div role="tabpanel" id={`${uid}-panel-${tab}`} aria-labelledby={`${uid}-tab-${tab}`}>
      {tab === "mw" ? (
        "error" in mw ? (
          <p data-testid="nr-error" role="alert" className="text-support-red">
            {mw.error}
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Mann-Whitney U</div>
                <div data-testid="mw-u" className="text-regular-strong text-primary">
                  {mw.uStat.toFixed(1)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">p-value</div>
                <div data-testid="mw-p" className="text-regular-strong text-primary">
                  {mw.pValue < 0.0001 ? "< 0.0001" : mw.pValue.toFixed(4)}
                </div>
                {mwPValueMethod ? (
                  <div data-testid="mw-p-method" className="text-secondary">
                    {mwPValueMethod}
                  </div>
                ) : null}
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">HL shift (A−B, 95% CI)</div>
                <div data-testid="mw-hl" className="text-regular-strong text-primary">
                  {mw.hlShift.toFixed(2)} [{mw.hlCiLow.toFixed(1)}, {mw.hlCiHigh.toFixed(1)}]
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">A12 / r_rb</div>
                <div data-testid="mw-a12" className="text-regular-strong text-primary">
                  {mw.a12.toFixed(3)} / {mw.rankBiserial.toFixed(3)}
                </div>
              </div>
            </div>
            <p data-testid="nr-summary" className="text-secondary">
              {mw.summary}
            </p>
          </div>
        )
      ) : "error" in wx ? (
        <p data-testid="nr-error" role="alert" className="text-support-red">
          {wx.error}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Wilcoxon W</div>
              <div data-testid="wx-w" className="text-regular-strong text-primary">
                {wx.wStat.toFixed(1)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p-value</div>
              <div data-testid="wx-p" className="text-regular-strong text-primary">
                {wx.pValue < 0.0001 ? "< 0.0001" : wx.pValue.toFixed(4)}
              </div>
              {wxPValueMethod ? (
                <div data-testid="wx-p-method" className="text-secondary">
                  {wxPValueMethod}
                </div>
              ) : null}
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Pseudomedian (95% CI)</div>
              <div data-testid="wx-pseudo" className="text-regular-strong text-primary">
                {wx.pseudomedian.toFixed(2)} [{wx.ciLow.toFixed(1)}, {wx.ciHigh.toFixed(1)}]
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">r_rb (matched)</div>
              <div className="text-regular-strong text-primary">
                {wx.rankBiserial.toFixed(3)}
              </div>
            </div>
          </div>
          <p data-testid="nr-summary" className="text-secondary">
            {wx.summary}
          </p>
        </div>
      )}
      </div>
    </section>
  );
}
