// HTS Z'-Factor, SSMD & Hit Calling Dialog (Roadmap D4-58).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeHitCalling,
  computeSsmd,
  computeZPrime,
  parseNumberList,
  parseStrictFinite,
} from "../lib/hts-zprime-ssmd";

export function HtsZprimeSsmdDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"zprime" | "ssmd" | "hit">("zprime");

  const [posText, setPosText] = useState("102, 98, 100, 101, 99");
  const [negText, setNegText] = useState("11, 9, 10, 12, 8");

  const [wellsText, setWellsText] = useState("10, 11, 9, 12, 10, 8, 11, 10, 42, 55");
  const [kText, setKText] = useState("3");
  const [dir, setDir] = useState<"high" | "low">("high");

  const zRes = useMemo(() => {
    const p = parseNumberList(posText);
    if (!p.ok) return p;
    const n = parseNumberList(negText);
    if (!n.ok) return n;
    return computeZPrime(p.values, n.values);
  }, [posText, negText]);

  const sRes = useMemo(() => {
    const p = parseNumberList(posText);
    if (!p.ok) return p;
    const n = parseNumberList(negText);
    if (!n.ok) return n;
    return computeSsmd(p.values, n.values);
  }, [posText, negText]);

  const hRes = useMemo(() => {
    const w = parseNumberList(wellsText);
    if (!w.ok) return w;
    const k = parseStrictFinite(kText);
    if (k === null) return { ok: false as const, error: "Threshold multiplier k must be a finite number." };
    return computeHitCalling(w.values, k, dir);
  }, [wellsText, kText, dir]);

  const activeResult = tab === "zprime" ? zRes : tab === "ssmd" ? sRes : hRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="HTS Assay QC: Z'-Factor, SSMD & Hit Calling"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="hts-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="HTS QC calculators">
          {(
            [
              ["zprime", "Z'-Factor QC"],
              ["ssmd", "SSMD"],
              ["hit", "Hit Calling"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`hts-tab-${id}`}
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

        {(tab === "zprime" || tab === "ssmd") && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Positive Controls</span>
              <input data-testid="hts-pos" value={posText} onChange={(e) => setPosText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Negative Controls</span>
              <input data-testid="hts-neg" value={negText} onChange={(e) => setNegText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
          </div>
        )}

        {tab === "hit" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="col-span-2 flex flex-col gap-1 text-secondary">
              <span>Sample Wells</span>
              <input data-testid="hts-wells" value={wellsText} onChange={(e) => setWellsText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <div className="flex gap-2">
              <label className="flex flex-1 flex-col gap-1 text-secondary">
                <span>k</span>
                <input data-testid="hts-k" value={kText} onChange={(e) => setKText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-1 flex-col gap-1 text-secondary">
                <span>Dir</span>
                <select
                  data-testid="hts-dir"
                  value={dir}
                  onChange={(e) => setDir(e.target.value as "high" | "low")}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                >
                  <option value="high">High</option>
                  <option value="low">Low</option>
                </select>
              </label>
            </div>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="hts-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "zprime" && zRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Z'-Factor</div>
                  <div data-testid="hts-zprime" className="text-regular-strong text-primary">
                    {zRes.zPrime.toFixed(4)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Assay Grade</div>
                  <div data-testid="hts-zgrade" className="text-regular-strong text-primary">
                    {zRes.grade}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">S/B · S/N</div>
                  <div className="text-regular-strong text-primary">
                    {zRes.sToB !== null ? zRes.sToB.toFixed(1) : "—"} · {zRes.sToN.toFixed(1)}
                  </div>
                </div>
              </>
            )}
            {tab === "ssmd" && sRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">SSMD</div>
                  <div data-testid="hts-ssmd" className="text-regular-strong text-primary">
                    {sRes.ssmd.toFixed(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Strength</div>
                  <div data-testid="hts-sgrade" className="text-regular-strong text-primary">
                    {sRes.grade}
                  </div>
                </div>
              </>
            )}
            {tab === "hit" && hRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Robust Hits (MAD)</div>
                  <div data-testid="hts-rhits" className="text-regular-strong text-primary">
                    {hRes.robustHits} / {hRes.n} ({hRes.robustRatePct.toFixed(1)}%)
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Classical Hits (SD)</div>
                  <div data-testid="hts-chits" className="text-regular-strong text-primary">
                    {hRes.classicalHits} / {hRes.n} ({hRes.classicalRatePct.toFixed(1)}%)
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
