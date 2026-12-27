// Brunner-Munzel Stochastic Equality Panel (Roadmap S2-90).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeBrunnerMunzel,
  parseStrictNumberList,
} from "../stats/column/brunner-munzel-suite";

export function BrunnerMunzelPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [xText, setXText] = useState("1, 2, 1, 2, 3, 2, 1");
  const [yText, setYText] = useState("3, 5, 4, 6, 4, 7, 5");

  const result = useMemo(() => {
    const px = parseStrictNumberList(xText);
    if (!px.ok) return { ok: false as const, error: `Group X: ${px.error}` };
    const py = parseStrictNumberList(yText);
    if (!py.ok) return { ok: false as const, error: `Group Y: ${py.error}` };
    return analyzeBrunnerMunzel({ groupX: px.values, groupY: py.values });
  }, [xText, yText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <h2 className="text-regular-strong text-primary">
        Brunner–Munzel Stochastic Equality &amp; Cliff&apos;s δ
      </h2>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Group X</span>
          <textarea
            data-testid="bm-x-input"
            rows={3}
            value={xText}
            onChange={(e) => setXText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Group Y</span>
          <textarea
            data-testid="bm-y-input"
            rows={3}
            value={yText}
            onChange={(e) => setYText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="bm-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">P(X &lt; Y) + ½tie</div>
              <div data-testid="bm-phat" className="text-regular-strong text-primary">
                {result.pHat.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Cliff&apos;s δ</div>
              <div data-testid="bm-delta" className="text-regular-strong text-primary">
                {result.cliffsDelta.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Vargha–Delaney A₁₂</div>
              <div data-testid="bm-a12" className="text-regular-strong text-primary">
                {result.varghaDelaneyA12.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Two-sided p</div>
              <div data-testid="bm-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 && result.pValue > 0
                  ? result.pValue.toExponential(2)
                  : result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="bm-insert-btn"
              onClick={() => onCreateTable?.(result.tableData)}
            >
              Insert Table
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
