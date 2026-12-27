// Clinical QC Westgard Multirules & Levey-Jennings Panel (Roadmap S2-57).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { runWestgardSpc, type WestgardSpcResult } from "../stats/column/westgard-spc";

const DEFAULT_VALUES = "100.2, 99.8, 100.5, 99.4, 101.0, 99.1, 100.3, 106.8";

function parseValues(raw: string): number[] | { error: string } {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length === 0) return { error: "Enter at least 2 QC measurements." };
  const nums = tokens.map(Number);
  if (nums.some((v) => !Number.isFinite(v))) {
    return { error: "All QC measurements must be finite numbers." };
  }
  return nums;
}

export function WestgardSpcPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: WestgardSpcResult) => void;
}) {
  const [text, setText] = useState(DEFAULT_VALUES);
  const [targetMean, setTargetMean] = useState("100");
  const [targetSd, setTargetSd] = useState("2");
  const [lsl, setLsl] = useState("92");
  const [usl, setUsl] = useState("108");

  const result = useMemo(() => {
    const parsed = parseValues(text);
    if ("error" in parsed) return parsed;
    return runWestgardSpc(parsed, {
      targetMean: targetMean.trim() ? Number(targetMean) : undefined,
      targetSd: targetSd.trim() ? Number(targetSd) : undefined,
      lsl: lsl.trim() ? Number(lsl) : undefined,
      usl: usl.trim() ? Number(usl) : undefined,
    });
  }, [text, targetMean, targetSd, lsl, usl]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <p className="text-secondary">Worked example prefilled — replace with your data before creating a table.</p>
      <h2 className="text-regular-strong text-primary">
        Westgard QC Multirules &amp; Capability (Cp / Cpk)
      </h2>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="flex flex-col gap-0.5 text-secondary">
          <span>Target Mean</span>
          <input value={targetMean} onChange={(e) => setTargetMean(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-0.5 text-secondary">
          <span>Target SD</span>
          <input value={targetSd} onChange={(e) => setTargetSd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-0.5 text-secondary">
          <span>LSL</span>
          <input value={lsl} onChange={(e) => setLsl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-0.5 text-secondary">
          <span>USL</span>
          <input value={usl} onChange={(e) => setUsl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-secondary">Ordered QC run values</span>
        <textarea
          data-testid="wg-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
        />
      </label>

      {"error" in result ? (
        <div role="alert" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Overall Status</div>
              <div data-testid="wg-status" className="text-regular-strong text-primary">
                {result.overallStatus}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Triggered Rules</div>
              <div data-testid="wg-rules" className="text-regular-strong text-primary">
                {result.triggeredRules.length > 0 ? result.triggeredRules.join(", ") : "None"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Cpk</div>
              <div data-testid="wg-cpk" className="text-regular-strong text-primary">
                {result.cpk !== null ? result.cpk.toFixed(2) : "—"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">I-MR UCL</div>
              <div data-testid="wg-imr" className="text-regular-strong text-primary">
                {result.imrUcl.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="wg-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create QC Log Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
