// Ordered-Alternative Nonparametric Trend Panel (Roadmap S2-72).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeJonckheereTerpstra,
  computePageL,
  parseNumericMatrix,
  parseOrderedGroups,
} from "../stats/column/ordered-trend-suite";

const DEFAULT_JT = [
  "Control: 2.1, 2.4, 2.0, 2.5, 2.2",
  "Low: 3.1, 3.5, 3.0, 3.3, 3.4",
  "Mid: 4.5, 4.9, 4.2, 4.7, 4.6",
  "High: 6.1, 6.5, 5.9, 6.4, 6.2",
].join("\n");

const DEFAULT_PAGE = [
  "10, 14, 18, 22",
  "12, 15, 19, 25",
  "9, 13, 17, 21",
  "11, 16, 20, 24",
  "8, 12, 15, 20",
  "13, 17, 21, 27",
].join("\n");

export function OrderedTrendPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"jt" | "page">("jt");
  const [jtText, setJtText] = useState(DEFAULT_JT);
  const [pageText, setPageText] = useState(DEFAULT_PAGE);

  const jtRes = useMemo(() => {
    const parsed = parseOrderedGroups(jtText);
    if (!parsed.ok) return parsed;
    return computeJonckheereTerpstra(parsed.groups);
  }, [jtText]);

  const pageRes = useMemo(() => {
    const parsed = parseNumericMatrix(pageText);
    if (!parsed.ok) return parsed;
    return computePageL(parsed.matrix);
  }, [pageText]);

  const active = tab === "jt" ? jtRes : pageRes;

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Ordered Trend Tests (Jonckheere-Terpstra &amp; Page&apos;s L)
        </h2>
        <div className="flex gap-1" role="tablist" aria-label="Trend test">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "jt"}
            data-testid="ot-tab-jt"
            onClick={() => setTab("jt")}
            className={`rounded px-2.5 py-1 text-small-strong ${
              tab === "jt"
                ? "bg-accent text-on-accent"
                : "bg-control text-secondary hover:text-primary"
            }`}
          >
            Jonckheere-Terpstra
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "page"}
            data-testid="ot-tab-page"
            onClick={() => setTab("page")}
            className={`rounded px-2.5 py-1 text-small-strong ${
              tab === "page"
                ? "bg-accent text-on-accent"
                : "bg-control text-secondary hover:text-primary"
            }`}
          >
            Page&apos;s L (Matched)
          </button>
        </div>
      </div>

      {tab === "jt" ? (
        <label className="flex flex-col gap-1 text-secondary">
          <span>Ordered independent groups (one per line: Label: v1, v2, ...)</span>
          <textarea
            data-testid="ot-jt-input"
            rows={4}
            value={jtText}
            onChange={(e) => setJtText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
      ) : (
        <label className="flex flex-col gap-1 text-secondary">
          <span>Matched block matrix (subjects as rows, ≥3 ordered conditions as cols)</span>
          <textarea
            data-testid="ot-page-input"
            rows={5}
            value={pageText}
            onChange={(e) => setPageText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
      )}

      {!active.ok ? (
        <div role="alert" data-testid="ot-error" className="rounded bg-control p-2 text-support-red">
          {active.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">{tab === "jt" ? "J Statistic" : "Page's L"}</div>
              <div data-testid="ot-stat" className="text-regular-strong text-primary">
                {tab === "jt" && jtRes.ok
                  ? jtRes.jStat.toFixed(1)
                  : pageRes.ok
                    ? pageRes.lStat.toFixed(1)
                    : "—"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">z-score</div>
              <div data-testid="ot-z" className="text-regular-strong text-primary">
                {active.z.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p (two-sided)</div>
              <div data-testid="ot-p" className="text-regular-strong text-primary">
                {active.pTwoSided < 1e-4 && active.pTwoSided > 0
                  ? active.pTwoSided.toExponential(2)
                  : active.pTwoSided.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="ot-insert-btn"
              onClick={() => onCreateTable?.(active.tableData)}
            >
              Insert Table
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
