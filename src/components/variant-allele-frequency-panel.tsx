// Variant Allele Frequency & Depth Panel (Roadmap S2-240).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeVariantAlleleFrequency, parseVariantCountsText } from "../stats/column/variant-allele-frequency";

const DEFAULT_INPUT = '25,75\n48,52\n5,95';

export function VariantAlleleFrequencyPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseVariantCountsText(text);
    return parsed.ok ? computeVariantAlleleFrequency({ variants: parsed.variants }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Variants (alt reads, ref reads)</span><textarea data-testid="vaf-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="vaf-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="vaf-output">
            mean VAF={result.meanVaf.toFixed(3)} | depth={result.meanDepth.toFixed(0)}x
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="vaf-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
