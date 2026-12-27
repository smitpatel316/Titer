// Gibson Assembly, Golden Gate & T4 Ligation Dialog (Roadmap D4-60).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeGibsonAssembly,
  computeGoldenGate,
  computeT4Ligation,
  parseStrictFinite,
} from "../lib/gibson-assembly-calc";

export function GibsonAssemblyDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"gibson" | "goldengate" | "ligation">("gibson");

  const [vecBp, setVecBp] = useState("5000");
  const [vecNg, setVecNg] = useState("100");
  const [insText, setInsText] = useState("1200, 800");
  const [ratio, setRatio] = useState("2");

  const [ggInserts, setGgInserts] = useState("3");
  const [ggAvgBp, setGgAvgBp] = useState("1000");

  const [ligInsBp, setLigInsBp] = useState("1000");
  const [ligRatio, setLigRatio] = useState("3");

  const gibsonRes = useMemo(() => {
    const bp = parseStrictFinite(vecBp);
    const ng = parseStrictFinite(vecNg);
    const r = parseStrictFinite(ratio);
    if (bp === null || ng === null || r === null) {
      return { ok: false as const, error: "Vector bp, ng, and ratio are required." };
    }
    const tokens = insText
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const insertBps = tokens.map(parseStrictFinite);
    if (insertBps.length === 0 || insertBps.some((v) => v === null)) {
      return { ok: false as const, error: "Enter valid numeric insert lengths (bp)." };
    }
    return computeGibsonAssembly({
      vectorBp: bp,
      vectorNg: ng,
      insertBps: insertBps as number[],
      molarRatio: r,
    });
  }, [vecBp, vecNg, insText, ratio]);

  const ggRes = useMemo(() => {
    const vals = [vecBp, vecNg, ggInserts, ggAvgBp, ratio].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All Golden Gate inputs are required." };
    }
    const [bp, ng, nIns, avg, r] = vals as number[];
    return computeGoldenGate({
      vectorBp: bp,
      vectorNg: ng,
      nInserts: nIns,
      avgInsertBp: avg,
      molarRatio: r,
    });
  }, [vecBp, vecNg, ggInserts, ggAvgBp, ratio]);

  const ligRes = useMemo(() => {
    const vals = [vecBp, vecNg, ligInsBp, ligRatio].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All T4 ligation inputs are required." };
    }
    const [vbp, vng, ibp, r] = vals as number[];
    return computeT4Ligation({ vectorBp: vbp, vectorNg: vng, insertBp: ibp, molarRatio: r });
  }, [vecBp, vecNg, ligInsBp, ligRatio]);

  const activeResult = tab === "gibson" ? gibsonRes : tab === "goldengate" ? ggRes : ligRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="DNA Assembly: Gibson, Golden Gate & T4 Ligation"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="gib-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="DNA assembly calculators">
          {(
            [
              ["gibson", "Gibson Assembly"],
              ["goldengate", "Golden Gate"],
              ["ligation", "T4 Ligation"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`gib-tab-${id}`}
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

        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 text-secondary">
            <span>Vector length (bp)</span>
            <input data-testid="gib-vec-bp" value={vecBp} onChange={(e) => setVecBp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
          <label className="flex flex-col gap-1 text-secondary">
            <span>Vector mass (ng)</span>
            <input data-testid="gib-vec-ng" value={vecNg} onChange={(e) => setVecNg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
          </label>
          {tab === "gibson" && (
            <>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Insert:Vector ratio</span>
                <input data-testid="gib-ratio" value={ratio} onChange={(e) => setRatio(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="col-span-3 flex flex-col gap-1 text-secondary">
                <span>Insert lengths (bp, comma-separated, 1–5)</span>
                <input data-testid="gib-inserts" value={insText} onChange={(e) => setInsText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
            </>
          )}
          {tab === "goldengate" && (
            <>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Ratio (I:V)</span>
                <input data-testid="gib-gg-ratio" value={ratio} onChange={(e) => setRatio(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span># Inserts</span>
                <input data-testid="gib-gg-n" value={ggInserts} onChange={(e) => setGgInserts(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Avg Insert (bp)</span>
                <input data-testid="gib-gg-bp" value={ggAvgBp} onChange={(e) => setGgAvgBp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
            </>
          )}
          {tab === "ligation" && (
            <>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Ratio (I:V)</span>
                <input data-testid="gib-lig-ratio" value={ligRatio} onChange={(e) => setLigRatio(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Insert length (bp)</span>
                <input data-testid="gib-lig-bp" value={ligInsBp} onChange={(e) => setLigInsBp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
            </>
          )}
        </div>

        {!activeResult.ok ? (
          <div role="alert" data-testid="gib-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "gibson" && gibsonRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Total pmol</div>
                  <div data-testid="gib-total-pmol" className="text-regular-strong text-primary">
                    {gibsonRes.totalPmol.toFixed(4)} pmol
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Total Mass</div>
                  <div data-testid="gib-total-ng" className="text-regular-strong text-primary">
                    {gibsonRes.totalNg.toFixed(1)} ng
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">NEB Window</div>
                  <div data-testid="gib-status" className="text-regular-strong text-primary">
                    {gibsonRes.status}
                  </div>
                </div>
              </>
            )}
            {tab === "goldengate" && ggRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Each Insert Mass</div>
                  <div data-testid="gib-gg-ing" className="text-regular-strong text-primary">
                    {ggRes.insertNgEach.toFixed(1)} ng
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Total DNA Mass</div>
                  <div data-testid="gib-gg-total" className="text-regular-strong text-primary">
                    {ggRes.totalDnaNg.toFixed(1)} ng
                  </div>
                </div>
              </>
            )}
            {tab === "ligation" && ligRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Insert Mass</div>
                  <div data-testid="gib-lig-ng" className="text-regular-strong text-primary">
                    {ligRes.insertNg.toFixed(1)} ng
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Total DNA</div>
                  <div data-testid="gib-lig-total" className="text-regular-strong text-primary">
                    {ligRes.totalNg.toFixed(1)} ng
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
