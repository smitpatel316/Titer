// Two-Sample Continuous Non-Inferiority Sample Size & Power Panel (Roadmap S2-285).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computePowerNoninferiorityMeans,
  parseStrictFinite,
} from "../stats/column/power-noninferiority-means";

export function PowerNoninferiorityMeansPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [sdStr, setSdStr] = useState("10");
  const [deltaStr, setDeltaStr] = useState("5");
  const [diffStr, setDiffStr] = useState("0");
  const [powerStr, setPowerStr] = useState("0.8");

  const result = useMemo(() => {
    const sd = parseStrictFinite(sdStr);
    const delta = parseStrictFinite(deltaStr);
    const diff = parseStrictFinite(diffStr);
    const power = parseStrictFinite(powerStr);
    return sd === null || delta === null || diff === null || power === null
      ? { ok: false as const, error: "SD, margin Δ, true difference, and power must be finite." }
      : computePowerNoninferiorityMeans({ sd, marginDelta: delta, trueDiff: diff, power });
  }, [sdStr, deltaStr, diffStr, powerStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Common SD</span>
          <input data-testid="pni-sd" value={sdStr} onChange={(e) => setSdStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>NI Margin Δ</span>
          <input data-testid="pni-delta" value={deltaStr} onChange={(e) => setDeltaStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>True Diff (T − C)</span>
          <input value={diffStr} onChange={(e) => setDiffStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Target Power</span>
          <input value={powerStr} onChange={(e) => setPowerStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="pni-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pni-output">
            n₁={result.n1} · n₂={result.n2} · N={result.nTotal} · Power={(result.achievedPower * 100).toFixed(1)}%
          </div>
          {onCreateTable && (
            <Button data-testid="pni-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
