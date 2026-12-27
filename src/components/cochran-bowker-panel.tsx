// Cochran's Q & Bowker's Symmetry Panel (Roadmap S2-70).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeBowkerSymmetry,
  computeCochranQ,
  parseBinaryBlocks,
  parseSquareCounts,
} from "../stats/contingency/cochran-bowker-suite";

const DEFAULT_COCHRAN = [
  "0, 0, 1",
  "0, 1, 1",
  "0, 0, 1",
  "0, 1, 1",
  "0, 0, 1",
  "1, 1, 1",
  "0, 1, 1",
  "0, 0, 1",
  "0, 0, 0",
  "0, 1, 1",
].join("\n");

const DEFAULT_BOWKER = "10, 12, 5\n2, 15, 10\n1, 2, 18";

export function CochranBowkerPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"cochran" | "bowker">("cochran");
  const [cochranText, setCochranText] = useState(DEFAULT_COCHRAN);
  const [bowkerText, setBowkerText] = useState(DEFAULT_BOWKER);

  const cochranRes = useMemo(() => {
    const parsed = parseBinaryBlocks(cochranText);
    if (!parsed.ok) return parsed;
    return computeCochranQ({ matrix: parsed.matrix });
  }, [cochranText]);

  const bowkerRes = useMemo(() => {
    const parsed = parseSquareCounts(bowkerText);
    if (!parsed.ok) return parsed;
    return computeBowkerSymmetry({ matrix: parsed.matrix });
  }, [bowkerText]);

  const active = tab === "cochran" ? cochranRes : bowkerRes;

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Cochran&apos;s Q &amp; Bowker&apos;s Paired Symmetry
        </h2>
        <div className="flex gap-1" role="tablist" aria-label="Matched categorical test">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "cochran"}
            data-testid="cb-tab-cochran"
            onClick={() => setTab("cochran")}
            className={`rounded px-2.5 py-1 text-small-strong ${
              tab === "cochran"
                ? "bg-accent text-on-accent"
                : "bg-control text-secondary hover:text-primary"
            }`}
          >
            Cochran&apos;s Q
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "bowker"}
            data-testid="cb-tab-bowker"
            onClick={() => setTab("bowker")}
            className={`rounded px-2.5 py-1 text-small-strong ${
              tab === "bowker"
                ? "bg-accent text-on-accent"
                : "bg-control text-secondary hover:text-primary"
            }`}
          >
            Bowker Symmetry
          </button>
        </div>
      </div>

      {tab === "cochran" ? (
        <label className="flex flex-col gap-1 text-secondary">
          <span>Matched binary blocks (0/1, one subject per line, ≥3 treatments)</span>
          <textarea
            data-testid="cb-cochran-input"
            rows={5}
            value={cochranText}
            onChange={(e) => setCochranText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
      ) : (
        <label className="flex flex-col gap-1 text-secondary">
          <span>Square paired contingency matrix (counts, one row per line)</span>
          <textarea
            data-testid="cb-bowker-input"
            rows={4}
            value={bowkerText}
            onChange={(e) => setBowkerText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
      )}

      {!active.ok ? (
        <div role="alert" data-testid="cb-error" className="rounded bg-control p-2 text-support-red">
          {active.error}
        </div>
      ) : (
        <>
          {tab === "cochran" && cochranRes.ok ? (
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Cochran&apos;s Q</div>
                <div data-testid="cb-stat" className="text-regular-strong text-primary">
                  {cochranRes.qStat.toFixed(3)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">p-value (df={cochranRes.df})</div>
                <div data-testid="cb-p" className="text-regular-strong text-primary">
                  {cochranRes.pValue < 1e-4 && cochranRes.pValue > 0
                    ? cochranRes.pValue.toExponential(2)
                    : cochranRes.pValue.toFixed(4)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Discordant Blocks</div>
                <div className="text-regular-strong text-primary">
                  {cochranRes.discordantBlocks} / {cochranRes.blocks}
                </div>
              </div>
            </div>
          ) : bowkerRes.ok ? (
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Bowker χ²</div>
                <div data-testid="cb-stat" className="text-regular-strong text-primary">
                  {bowkerRes.chi2.toFixed(3)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">p-value (df={bowkerRes.df})</div>
                <div data-testid="cb-p" className="text-regular-strong text-primary">
                  {bowkerRes.pValue < 1e-4 && bowkerRes.pValue > 0
                    ? bowkerRes.pValue.toExponential(2)
                    : bowkerRes.pValue.toFixed(4)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Net Shift</div>
                <div className="text-regular-strong text-primary">
                  {bowkerRes.netShiftPct.toFixed(1)}%
                </div>
              </div>
            </div>
          ) : null}

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="cb-insert-btn"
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
