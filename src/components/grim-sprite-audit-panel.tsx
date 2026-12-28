// GRIM & GRIMMER Granularity Consistency Audit Panel (Roadmap S2-150).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeGrimGrimmerAudit,
  parseStrictFinite,
} from "../stats/column/grim-sprite-audit";

export function GrimSpriteAuditPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [mean, setMean] = useState("3.45");
  const [sd, setSd] = useState("1.20");
  const [n, setN] = useState("20");
  const [decimals, setDecimals] = useState("2");
  const [items, setItems] = useState("1");

  const result = useMemo(() => {
    const pm = parseStrictFinite(mean);
    const pn = parseStrictFinite(n);
    const pd = parseStrictFinite(decimals);
    const pi = parseStrictFinite(items);
    const ps = sd.trim() === "" ? undefined : parseStrictFinite(sd);
    if (pm === null || pn === null || pd === null || pi === null || (sd.trim() !== "" && ps === null)) {
      return { ok: false as const, error: "Mean, n, decimals, items, and optional SD must be finite numbers." };
    }
    return computeGrimGrimmerAudit({
      mean: pm,
      sd: ps ?? undefined,
      n: pn,
      decimals: pd,
      items: pi,
    });
  }, [mean, sd, n, decimals, items]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          GRIM & GRIMMER Granularity Audit
        </h2>
        {result.ok && (
          <span className="text-secondary">
            N_max = {result.nMax.toFixed(0)} · Sums: {result.candidateSums.join(", ") || "none"}
          </span>
        )}
      </div>

      <div className="grid grid-cols-5 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Mean</span>
          <input data-testid="grim-mean" value={mean} onChange={(e) => setMean(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>SD (opt.)</span>
          <input data-testid="grim-sd" value={sd} onChange={(e) => setSd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>n</span>
          <input data-testid="grim-n" value={n} onChange={(e) => setN(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Decimals</span>
          <input value={decimals} onChange={(e) => setDecimals(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Items</span>
          <input value={items} onChange={(e) => setItems(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="grim-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">GRIM (Mean)</div>
              <div data-testid="grim-verdict" className="text-regular-strong text-primary">
                {result.grimConsistent ? "PASS" : "FAIL"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">GRIMMER (SD)</div>
              <div data-testid="grimmer-verdict" className="text-regular-strong text-primary">
                {result.grimmerConsistent === null ? "N/A" : result.grimmerConsistent ? "PASS" : "FAIL"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Granularity Limit</div>
              <div className="text-regular-strong text-primary">
                N_max = {result.nMax.toFixed(0)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end">
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="grim-insert-btn"
                onClick={() => onCreateTable(result.tableData)}
              >
                Insert Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
