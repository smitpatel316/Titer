// Paired Hotelling's T^2 Profile Analysis Panel (Roadmap S2-273).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHotellingT2PairedProfile, parseProfileMatrixText } from "../stats/multiple/hotelling-t2-paired-profile";

const DEFAULT_PROF = "t1,t2,t3\n10,14,19\n12,15,21\n9,13,18\n11,16,22\n13,17,24\n10,15,20\n14,18,25";

export function HotellingT2PairedProfilePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_PROF);
  const result = useMemo(() => {
    const p = parseProfileMatrixText(text);
    return p.ok ? computeHotellingT2PairedProfile({ matrix: p.matrix }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Paired profile matrix (n × p, n &gt; p)</span><textarea data-testid="ht2-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="ht2-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ht2-output">
            T²={result.flatT2.toFixed(2)} | Flat p={result.flatP.toFixed(4)} | Level p={result.levelP.toFixed(4)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="ht2-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
