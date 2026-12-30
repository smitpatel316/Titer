// MERFISH / seqFISH Multiplexed Panel Planner Dialog (Roadmap D4-272).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeMerfishCodebook,
  computeMerfishImaging,
  computeMerfishStorage,
  parseStrictFinite,
} from "../lib/merfish-seqfish-panel-calc";

type Tab = "merfish-codebook" | "merfish-imaging" | "merfish-storage";

export function MerfishSeqfishPanelDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("merfish-codebook");
  const [nBits, setNBits] = useState("16");
  const [targetGenes, setTargetGenes] = useState("50");
  const [nRounds, setNRounds] = useState("8");
  const [nChannels, setNChannels] = useState("2");
  const [nFovs, setNFovs] = useState("100");
  const [nZPlanes, setNZPlanes] = useState("7");
  const [secPerPlane, setSecPerPlane] = useState("0.2");
  const [widthPx, setWidthPx] = useState("2048");
  const [heightPx, setHeightPx] = useState("2048");

  const cbRes = useMemo(() => {
    const b = parseStrictFinite(nBits);
    const g = parseStrictFinite(targetGenes);
    return b === null || g === null
      ? { ok: false as const, error: "Bits and target genes must be finite integers." }
      : computeMerfishCodebook({ nBits: b, targetGenes: g });
  }, [nBits, targetGenes]);

  const imgRes = useMemo(() => {
    const r = parseStrictFinite(nRounds);
    const c = parseStrictFinite(nChannels);
    const f = parseStrictFinite(nFovs);
    const z = parseStrictFinite(nZPlanes);
    const s = parseStrictFinite(secPerPlane);
    return r === null || c === null || f === null || z === null || s === null
      ? { ok: false as const, error: "Imaging parameters must be finite." }
      : computeMerfishImaging({ nRounds: r, nChannels: c, nFovs: f, nZPlanes: z, secPerPlane: s });
  }, [nRounds, nChannels, nFovs, nZPlanes, secPerPlane]);

  const storRes = useMemo(() => {
    const w = parseStrictFinite(widthPx);
    const h = parseStrictFinite(heightPx);
    const frames = imgRes.ok ? imgRes.totalFrames : 11200;
    return w === null || h === null
      ? { ok: false as const, error: "Pixel dimensions must be finite." }
      : computeMerfishStorage({ totalFrames: frames, widthPx: w, heightPx: h });
  }, [imgRes, widthPx, heightPx]);

  const active = tab === "merfish-codebook" ? cbRes : tab === "merfish-imaging" ? imgRes : storRes;

  return (
    <Dialog open={open} onClose={onClose} title="MERFISH / seqFISH Panel Planner">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([
            ["merfish-codebook", "Codebook"],
            ["merfish-imaging", "Imaging"],
            ["merfish-storage", "Storage"],
          ] as [Tab, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-testid={`merfish-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "merfish-codebook" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Bits (8–32)</span>
              <input data-testid="merfish-bits" value={nBits} onChange={(e) => setNBits(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Target Genes</span>
              <input data-testid="merfish-genes" value={targetGenes} onChange={(e) => setTargetGenes(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
          </div>
        )}
        {tab === "merfish-imaging" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Rounds</span>
              <input data-testid="merfish-rounds" value={nRounds} onChange={(e) => setNRounds(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Channels</span>
              <input value={nChannels} onChange={(e) => setNChannels(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>FOVs</span>
              <input value={nFovs} onChange={(e) => setNFovs(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Z-Planes</span>
              <input value={nZPlanes} onChange={(e) => setNZPlanes(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Sec/Plane</span>
              <input value={secPerPlane} onChange={(e) => setSecPerPlane(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
          </div>
        )}
        {tab === "merfish-storage" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Width (px)</span>
              <input value={widthPx} onChange={(e) => setWidthPx(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Height (px)</span>
              <input value={heightPx} onChange={(e) => setHeightPx(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
          </div>
        )}

        {!active.ok ? (
          <div role="alert" data-testid="merfish-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {active.error}
          </div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="merfish-output">
              {tab === "merfish-codebook" && cbRes.ok && `Bound=${cbRes.mhd4Bound} · Raw=${cbRes.rawWords}`}
              {tab === "merfish-imaging" && imgRes.ok && `Frames=${imgRes.totalFrames} · Time=${imgRes.totalMinutes.toFixed(1)}m`}
              {tab === "merfish-storage" && storRes.ok && `Raw=${storRes.rawGib.toFixed(1)}GiB`}
            </div>
            {onCreateTable && (
              <Button data-testid="merfish-insert-btn" onClick={() => onCreateTable(active.tableData)}>
                Insert Table
              </Button>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
