// CLSI EP28-A3c Reference Interval Verification Panel (Roadmap S2-278).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp28RefInterval,
  parseRefSampleText,
} from "../stats/column/clsi-ep28-ref-interval";

const DEFAULT_SAMPLE =
  "4.2, 4.5, 4.6, 4.8, 4.9, 5.0, 5.1, 5.1, 5.2, 5.3, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 6.0, 6.2, 6.8";

function parseBound(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function ClsiEp28RefIntervalPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [rawSample, setRawSample] = useState(DEFAULT_SAMPLE);
  const [refLowStr, setRefLowStr] = useState("4.3");
  const [refHighStr, setRefHighStr] = useState("6.5");

  const result = useMemo(() => {
    const parsed = parseRefSampleText(rawSample);
    if (!parsed.ok) return parsed;
    const lo = parseBound(refLowStr);
    const hi = parseBound(refHighStr);
    if (lo === null || hi === null) {
      return { ok: false as const, error: "Claimed reference limits must be finite numbers." };
    }
    return computeClsiEp28RefInterval({ values: parsed.values, refLow: lo, refHigh: hi });
  }, [rawSample, refLowStr, refHighStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Claimed Lower Limit</span>
          <input
            data-testid="ep28-low"
            value={refLowStr}
            onChange={(e) => setRefLowStr(e.target.value)}
            className="w-full rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Claimed Upper Limit</span>
          <input
            data-testid="ep28-high"
            value={refHighStr}
            onChange={(e) => setRefHighStr(e.target.value)}
            className="w-full rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Reference Sample Values (comma or whitespace separated)</span>
        <textarea
          data-testid="ep28-input"
          rows={3}
          value={rawSample}
          onChange={(e) => setRawSample(e.target.value)}
          className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
        />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ep28-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep28-output">
            Outside={result.outsideCount}/{result.n} ({result.verified ? "VERIFIED" : "FAIL"}) · P2.5={result.p2_5.toFixed(2)} · P97.5={result.p97_5.toFixed(2)} · Reed={result.outlierFlag ? "FLAG" : "OK"}
          </div>
          {onCreateTable && (
            <Button data-testid="ep28-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
