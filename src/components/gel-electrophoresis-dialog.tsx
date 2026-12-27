// Gel Electrophoresis MW/bp Ladder, SDS-PAGE & Agarose Recipe Dialog (Roadmap D4-22).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAgaroseGelRecipe,
  computeSdsPageRecipe,
  fitGelLadder,
} from "../lib/gel-electrophoresis";

const DEFAULT_LADDER_TEXT = ["10, 100", "20, 50", "30, 25", "40, 12.5"].join("\n");

const DECIMAL_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
function parseDecimal(tok: string): number {
  return DECIMAL_RE.test(tok) ? Number(tok) : Number.NaN;
}

function parseLadder(raw: string): { distanceMm: number; size: number }[] | { error: string } {
  if (raw.length > 200_000) return { error: "Input too large (200k character cap)." };
  const lines = raw.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const bands: { distanceMm: number; size: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i]!.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length !== 2) {
      return { error: `Ladder row ${i + 1} must have 2 numbers (distance mm, size).` };
    }
    const distanceMm = parseDecimal(tokens[0]!);
    const size = parseDecimal(tokens[1]!);
    if (!Number.isFinite(distanceMm) || !Number.isFinite(size)) {
      return { error: `Ladder row ${i + 1} contains a non-numeric value.` };
    }
    bands.push({ distanceMm, size });
  }
  return bands;
}

export function GelElectrophoresisDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"ladder" | "sds" | "agarose">("ladder");
  const [ladderText, setLadderText] = useState(DEFAULT_LADDER_TEXT);
  const [ladderUnit, setLadderUnit] = useState<"kDa" | "bp">("kDa");
  const [unknownDist, setUnknownDist] = useState("25");

  const [sdsPct, setSdsPct] = useState("10");
  const [sdsVol, setSdsVol] = useState("10");
  const [sdsStock, setSdsStock] = useState<30 | 40>(30);

  const [agarPct, setAgarPct] = useState("1.0");
  const [agarVol, setAgarVol] = useState("50");

  const ladder = useMemo(() => {
    const bands = parseLadder(ladderText);
    if ("error" in bands) return bands;
    return fitGelLadder({
      ladder: bands,
      unknowns: [parseDecimal(unknownDist.trim())],
      unit: ladderUnit,
    });
  }, [ladderText, ladderUnit, unknownDist]);
  const sds = useMemo(
    () =>
      computeSdsPageRecipe({
        targetPct: parseDecimal(sdsPct),
        volumeMl: parseDecimal(sdsVol),
        stockPct: sdsStock,
      }),
    [sdsPct, sdsVol, sdsStock],
  );
  const agarose = useMemo(
    () =>
      computeAgaroseGelRecipe({
        agarosePct: parseDecimal(agarPct),
        bufferVolumeMl: parseDecimal(agarVol),
      }),
    [agarPct, agarVol],
  );

  const activeTable =
    tab === "ladder" && !("error" in ladder)
      ? ladder.table
      : tab === "sds" && !("error" in sds)
        ? sds.table
        : tab === "agarose" && !("error" in agarose)
          ? agarose.table
          : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Gel Electrophoresis Ladder & Recipe Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="ge-create-table"
            onClick={() => onCreateTable(activeTable)}
          >
            Create Gel Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Gel calculator">
          {(
            [
              ["ladder", "MW/bp Ladder Fit"],
              ["sds", "SDS-PAGE Recipe"],
              ["agarose", "Agarose Gel Recipe"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`ge-tabbtn-${id}`}
              aria-controls={`ge-panel-${id}`}
              aria-selected={tab === id}
              tabIndex={tab === id ? 0 : -1}
              data-testid={`ge-tab-${id}`}
              onClick={() => setTab(id)}
              onKeyDown={(e) => {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                e.preventDefault();
                const tabIds = ["ladder", "sds", "agarose"] as const;
                const idx = tabIds.indexOf(id);
                const next =
                  tabIds[(idx + (e.key === "ArrowRight" ? 1 : -1) + tabIds.length) % tabIds.length]!;
                setTab(next);
                document.getElementById(`ge-tabbtn-${next}`)?.focus();
              }}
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

        {tab === "ladder" && (
          <div className="flex flex-col gap-2" role="tabpanel" id="ge-panel-ladder" aria-labelledby="ge-tabbtn-ladder">
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>Ladder bands (<code>distance mm, size</code> per line)</span>
              <textarea
                data-testid="ge-ladder"
                value={ladderText}
                onChange={(e) => setLadderText(e.target.value)}
                rows={4}
                className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
              />
            </label>
            <div className="flex gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Unknown Band Distance (mm)</span>
                <input value={unknownDist} onChange={(e) => setUnknownDist(e.target.value)} className="w-32 rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Size unit</span>
                <select value={ladderUnit} onChange={(e) => setLadderUnit(e.target.value as "kDa" | "bp")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
                  <option value="kDa">kDa</option>
                  <option value="bp">bp</option>
                </select>
              </label>
            </div>
            {"error" in ladder ? (
              <div role="alert" className="rounded bg-control p-2 text-support-red">{ladder.error}</div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Predicted Size</div>
                  <div data-testid="ge-pred" className="text-regular-strong text-primary">
                    {ladder.predictions[0]!.predictedSize.toFixed(1)} {ladder.unit}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Calibration R²</div>
                  <div className="text-regular-strong text-primary">{ladder.rSquared.toFixed(4)}</div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "sds" && (
          <div role="tabpanel" id="ge-panel-sds" aria-labelledby="ge-tabbtn-sds" className="flex flex-col gap-2">
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Target %</span>
                <input value={sdsPct} onChange={(e) => setSdsPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Volume (mL)</span>
                <input value={sdsVol} onChange={(e) => setSdsVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Stock %</span>
                <select value={String(sdsStock)} onChange={(e) => setSdsStock(Number(e.target.value) as 30 | 40)} className="rounded border border-separator bg-control px-2 py-1 text-primary">
                  <option value="30">30%</option>
                  <option value="40">40%</option>
                </select>
              </label>
            </div>
            {"error" in sds ? (
              <div role="alert" className="rounded bg-control p-2 text-support-red">{sds.error}</div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Acrylamide Stock</div>
                  <div data-testid="ge-acryl" className="text-regular-strong text-primary">
                    {sds.acrylamideMl.toFixed(2)} mL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Water</div>
                  <div className="text-regular-strong text-primary">{sds.waterMl.toFixed(2)} mL</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">TEMED</div>
                  <div className="text-regular-strong text-primary">{sds.temedUl.toFixed(1)} µL</div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "agarose" && (
          <div role="tabpanel" id="ge-panel-agarose" aria-labelledby="ge-tabbtn-agarose" className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Agarose %</span>
                <input value={agarPct} onChange={(e) => setAgarPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Volume (mL)</span>
                <input value={agarVol} onChange={(e) => setAgarVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
            </div>
            {"error" in agarose ? (
              <div role="alert" className="rounded bg-control p-2 text-support-red">{agarose.error}</div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Agarose Powder</div>
                  <div data-testid="ge-agarose" className="text-regular-strong text-primary">
                    {agarose.agaroseGrams.toFixed(2)} g
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">50× TAE Stock</div>
                  <div className="text-regular-strong text-primary">{agarose.tae50xMl.toFixed(2)} mL</div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
