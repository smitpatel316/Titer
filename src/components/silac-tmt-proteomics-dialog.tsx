// SILAC, TMT Multiplexing & Trypsin Digestion Dialog (Roadmap D4-86).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeSilacIncorporation,
  computeTmtLabeling,
  computeTrypsinDigest,
  parseStrictFinite,
} from "../lib/silac-tmt-proteomics-calc";

export function SilacTmtProteomicsDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"silac" | "tmt" | "digest">("silac");

  const [heavy, setHeavy] = useState("960");
  const [light, setLight] = useState("40");

  const [protCh, setProtCh] = useState("50");
  const [channels, setChannels] = useState("16");

  const [protUg, setProtUg] = useState("100");
  const [rxnVol, setRxnVol] = useState("100");
  const [ratio, setRatio] = useState("50");
  const [stock, setStock] = useState("0.5");

  const silacRes = useMemo(() => {
    const h = parseStrictFinite(heavy);
    const l = parseStrictFinite(light);
    if (h === null || l === null) return { ok: false as const, error: "Heavy and light intensities are required." };
    return computeSilacIncorporation({ heavyIntensity: h, lightIntensity: l });
  }, [heavy, light]);

  const tmtRes = useMemo(() => {
    const p = parseStrictFinite(protCh);
    const c = parseStrictFinite(channels);
    if (p === null || c === null) return { ok: false as const, error: "Protein mass and channels are required." };
    return computeTmtLabeling({ proteinUgPerChannel: p, channels: c });
  }, [protCh, channels]);

  const digRes = useMemo(() => {
    const vals = [protUg, rxnVol, ratio, stock].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "All trypsin digest inputs are required." };
    const [vp, vr, vd, vs] = vals as number[];
    return computeTrypsinDigest({ proteinUg: vp, reactionVolUl: vr, enzymeRatioDenom: vd, enzymeStockUgUl: vs });
  }, [protUg, rxnVol, ratio, stock]);

  const activeResult = tab === "silac" ? silacRes : tab === "tmt" ? tmtRes : digRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="SILAC Incorporation, TMT Labeling & Trypsin Digest"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="prot-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Proteomics calculators">
          {(
            [
              ["silac", "SILAC %"],
              ["tmt", "TMT Plex"],
              ["digest", "Trypsin Digest"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`prot-tab-${id}`}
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

        {tab === "silac" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Heavy Intensity</span>
              <input data-testid="prot-heavy" value={heavy} onChange={(e) => setHeavy(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Light Intensity</span>
              <input value={light} onChange={(e) => setLight(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "tmt" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Protein / Channel (µg)</span>
              <input value={protCh} onChange={(e) => setProtCh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Channels (2–32)</span>
              <input data-testid="prot-ch" value={channels} onChange={(e) => setChannels(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "digest" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Protein (µg)</span>
              <input value={protUg} onChange={(e) => setProtUg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Final Rxn Vol (µL)</span>
              <input value={rxnVol} onChange={(e) => setRxnVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>1:N Ratio (N)</span>
              <input value={ratio} onChange={(e) => setRatio(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Stock (µg/µL)</span>
              <input value={stock} onChange={(e) => setStock(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="prot-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "silac" && silacRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Incorporation</div>
                  <div data-testid="prot-inc" className="text-regular-strong text-primary">
                    {silacRes.incorporationPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">H / L Ratio</div>
                  <div className="text-regular-strong text-primary">
                    {silacRes.hlRatio.toFixed(1)}
                  </div>
                </div>
              </>
            )}
            {tab === "tmt" && tmtRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">TMT / Channel</div>
                  <div data-testid="prot-tmt-ch" className="text-regular-strong text-primary">
                    {tmtRes.reagentPerChannelUg.toFixed(0)} µg
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Total TMT</div>
                  <div className="text-regular-strong text-primary">
                    {tmtRes.totalReagentMg.toFixed(2)} mg
                  </div>
                </div>
              </>
            )}
            {tab === "digest" && digRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Trypsin Vol</div>
                  <div data-testid="prot-tryp" className="text-regular-strong text-primary">
                    {digRes.proteaseUl.toFixed(1)} µL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">100 mM DTT</div>
                  <div className="text-regular-strong text-primary">
                    {digRes.dttUl.toFixed(1)} µL
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">200 mM IAA</div>
                  <div className="text-regular-strong text-primary">
                    {digRes.iaaUl.toFixed(1)} µL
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
