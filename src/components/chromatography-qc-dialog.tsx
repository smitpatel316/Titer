// Chromatography & HPLC/FPLC System Suitability Dialog (Roadmap D4-20).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeChromatographyPeak, computeInjectionRsd, computePeakResolution } from "../lib/chromatography-qc";

export function ChromatographyQcDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"peak" | "res" | "rsd">("peak");
  const [tR, setTR] = useState("10.0");
  const [t0, setT0] = useState("1.0");
  const [w50, setW50] = useState("0.20");
  const [front05, setFront05] = useState("0.20");
  const [tail05, setTail05] = useState("0.24");
  const [colLen, setColLen] = useState("150");
  const [widthMethod, setWidthMethod] = useState<"half-height" | "tangent">("half-height");
  const [rsdLimit, setRsdLimit] = useState("2");

  const [tR1, setTR1] = useState("8.0");
  const [w1, setW1] = useState("0.20");
  const [tR2, setTR2] = useState("8.8");
  const [w2, setW2] = useState("0.20");

  const [areas, setAreas] = useState("1002, 998, 1005, 995, 1000, 1000");

  // Blank optional fields are omitted, not Number("") = 0 (C11).
  const optNum = (v: string) => (v.trim() === "" ? undefined : Number(v));

  const peak = useMemo(
    () =>
      computeChromatographyPeak({
        tR: Number(tR),
        t0: optNum(t0),
        widthMethod,
        width: Number(w50),
        frontWidth05: optNum(front05),
        tailWidth05: optNum(tail05),
        columnLengthMm: optNum(colLen),
      }),
    [tR, t0, w50, front05, tail05, colLen, widthMethod],
  );

  const res = useMemo(
    () =>
      computePeakResolution({
        t0: optNum(t0),
        tR1: Number(tR1),
        w50_1: Number(w1),
        tR2: Number(tR2),
        w50_2: Number(w2),
      }),
    [t0, tR1, w1, tR2, w2],
  );

  const rsd = useMemo(() => {
    const nums = areas
      .split(/[\s,;]+/)
      .filter(Boolean)
      .map(Number);
    return computeInjectionRsd({ values: nums, maxRsdPct: Number(rsdLimit) });
  }, [areas, rsdLimit]);

  const activeTable =
    tab === "peak" && !("error" in peak)
      ? peak.table
      : tab === "res" && !("error" in res)
        ? res.table
        : tab === "rsd" && !("error" in rsd)
          ? rsd.table
          : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="HPLC / FPLC System Suitability (USP <621>)"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button variant="accent" data-testid="cq-create-table" onClick={() => onCreateTable(activeTable)}>
            Create Suitability Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div
          className="flex gap-1"
          role="tablist"
          tabIndex={-1}
          aria-label="Suitability check"
          onKeyDown={(e) => {
            if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
            const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
            const idx = tabs.indexOf(document.activeElement as HTMLButtonElement);
            if (idx < 0) return;
            const next = tabs[(idx + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]!;
            next.focus();
            next.click();
          }}
        >
          {(
            [
              ["peak", "Peak Plates & Tailing"],
              ["res", "Resolution (Rs)"],
              ["rsd", "Injection %RSD"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`cq-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "peak" && (
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-1.5 text-secondary">
              <span>Width method</span>
              <select
                data-testid="cq-width-method"
                value={widthMethod}
                onChange={(e) => setWidthMethod(e.target.value as "half-height" | "tangent")}
                className="rounded border border-separator bg-control px-2 py-0.5 text-primary"
              >
                <option value="half-height">Half-height (5.54)</option>
                <option value="tangent">Tangent (16)</option>
              </select>
              <span>Blank t0 / front / tail / column = omitted</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>tR (min)</span>
                <input
                  value={tR}
                  onChange={(e) => setTR(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>t0 (min)</span>
                <input
                  value={t0}
                  onChange={(e) => setT0(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>{widthMethod === "half-height" ? "W50 (min)" : "Tangent width (min)"}</span>
                <input
                  value={w50}
                  onChange={(e) => setW50(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Front a0.05</span>
                <input
                  value={front05}
                  onChange={(e) => setFront05(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Tail b0.05</span>
                <input
                  value={tail05}
                  onChange={(e) => setTail05(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Column (mm)</span>
                <input
                  value={colLen}
                  onChange={(e) => setColLen(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {"error" in peak ? (
              <div role="alert" className="rounded bg-control p-2 text-support-red">
                {peak.error}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Plates (N)</div>
                  <div data-testid="cq-plates" className="text-regular-strong text-primary">
                    {Math.round(peak.theoreticalPlates).toString()}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">USP Tailing (T)</div>
                  <div data-testid="cq-tailing" className="text-regular-strong text-primary">
                    {peak.uspTailingFactor !== null ? peak.uspTailingFactor.toFixed(2) : "—"}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Capacity Factor (k&apos;)</div>
                  <div className="text-regular-strong text-primary">
                    {peak.capacityFactor !== null ? peak.capacityFactor.toFixed(2) : "—"}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "res" && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>t0 (min, blank = no α)</span>
                <input
                  data-testid="cq-res-t0"
                  value={t0}
                  onChange={(e) => setT0(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>tR1 (min)</span>
                <input
                  value={tR1}
                  onChange={(e) => setTR1(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>W50_1</span>
                <input
                  value={w1}
                  onChange={(e) => setW1(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>tR2 (min)</span>
                <input
                  value={tR2}
                  onChange={(e) => setTR2(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>W50_2</span>
                <input
                  value={w2}
                  onChange={(e) => setW2(e.target.value)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                />
              </label>
            </div>
            {"error" in res ? (
              <div role="alert" className="rounded bg-control p-2 text-support-red">
                {res.error}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Resolution (Rs)</div>
                  <div data-testid="cq-rs" className="text-regular-strong text-primary">
                    {res.resolution.toFixed(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Selectivity (α)</div>
                  <div className="text-regular-strong text-primary">
                    {res.selectivity !== null ? res.selectivity.toFixed(3) : "— (needs t0)"}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "rsd" && (
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-1.5 text-secondary">
              <span>Acceptance limit %RSD (set per your method)</span>
              <input
                data-testid="cq-rsd-limit"
                value={rsdLimit}
                onChange={(e) => setRsdLimit(e.target.value)}
                className="w-20 rounded border border-separator bg-control px-2 py-0.5 text-primary"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>Replicate values (areas, heights, …)</span>
              <input
                value={areas}
                onChange={(e) => setAreas(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
              />
            </label>
            {"error" in rsd ? (
              <div role="alert" className="rounded bg-control p-2 text-support-red">
                {rsd.error}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">%RSD</div>
                  <div className="text-regular-strong text-primary">{rsd.rsdPct.toFixed(2)}%</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Status (≤ {rsd.maxRsdPct}%)</div>
                  <div data-testid="cq-rsd-status" className="text-regular-strong text-primary">
                    {rsd.pass ? "PASS" : "FAIL"}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
