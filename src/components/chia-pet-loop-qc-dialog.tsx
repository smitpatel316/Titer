import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeChiaPetAnchorQc, computeChiaPetMix, computeChiaPetPetQc, parseStrictFinite } from "../lib/chia-pet-loop-qc-calc";

type Tab = "cp-ligation-mix" | "cp-pet-qc" | "cp-anchor-qc";

export function ChiaPetLoopQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cp-ligation-mix");
  const [samples, setSamples] = useState("2");
  const [cellsM, setCellsM] = useState("20");
  const [linkerPmol, setLinkerPmol] = useState("200");
  const [abUg, setAbUg] = useState("20");
  const [ovg, setOvg] = useState("10");

  const [validPets, setValidPets] = useState("30000000");
  const [selfPets, setSelfPets] = useState("12000000");
  const [intraPets, setIntraPets] = useState("9000000");
  const [interPets, setInterPets] = useState("3000000");

  const [frip, setFrip] = useState("26");
  const [dupPct, setDupPct] = useState("19");
  const [clusters, setClusters] = useState("8500");

  const mixRes = useMemo(() => {
    const s = parseStrictFinite(samples); const c = parseStrictFinite(cellsM); const l = parseStrictFinite(linkerPmol); const a = parseStrictFinite(abUg); const o = parseStrictFinite(ovg);
    if (s === null || c === null || l === null || a === null || o === null) return { ok: false as const, error: "All mix fields must be finite numbers." };
    return computeChiaPetMix({ sampleCount: s, cellsPerRxnMillions: c, bridgeLinkerPmolPerRxn: l, antibodyUgPerRxn: a, overagePct: o });
  }, [samples, cellsM, linkerPmol, abUg, ovg]);

  const petRes = useMemo(() => {
    const vp = parseStrictFinite(validPets); const sp = parseStrictFinite(selfPets); const ip = parseStrictFinite(intraPets); const xp = parseStrictFinite(interPets);
    if (vp === null || sp === null || ip === null || xp === null) return { ok: false as const, error: "All PET count fields must be finite numbers." };
    return computeChiaPetPetQc({ linkerValidPets: vp, selfLigationPets: sp, intraLongPetsGt8kb: ip, interChromPets: xp });
  }, [validPets, selfPets, intraPets, interPets]);

  const ancRes = useMemo(() => {
    const f = parseStrictFinite(frip); const d = parseStrictFinite(dupPct); const cl = parseStrictFinite(clusters);
    if (f === null || d === null || cl === null) return { ok: false as const, error: "All anchor QC fields must be finite numbers." };
    return computeChiaPetAnchorQc({ anchorFripPct: f, pcrDupPct: d, pet2PlusClusters: cl });
  }, [frip, dupPct, clusters]);

  const active = tab === "cp-ligation-mix" ? mixRes : tab === "cp-pet-qc" ? petRes : ancRes;

  return (
    <Dialog open={open} onClose={onClose} title="ChIA-PET Chromatin Interaction QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["cp-ligation-mix", "Linker / ChIP Mix"], ["cp-pet-qc", "PET Ratio QC"], ["cp-anchor-qc", "Anchor / Clusters"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`cp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "cp-ligation-mix" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Sample count</span><input aria-label="Sample count" value={samples} onChange={(e) => setSamples(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cells / rxn (millions)</span><input aria-label="Cells per reaction (millions)" value={cellsM} onChange={(e) => setCellsM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Bridge linker / rxn (pmol)</span><input aria-label="Bridge linker per reaction (pmol)" value={linkerPmol} onChange={(e) => setLinkerPmol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>ChIP antibody / rxn (ug)</span><input aria-label="ChIP antibody per reaction (ug)" value={abUg} onChange={(e) => setAbUg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Overage (%)</span><input aria-label="Overage (%)" value={ovg} onChange={(e) => setOvg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "cp-pet-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Linker-valid PETs</span><input aria-label="Linker-valid PETs" value={validPets} onChange={(e) => setValidPets(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Self-ligation PETs (&lt;8 kb)</span><input aria-label="Self-ligation PETs" value={selfPets} onChange={(e) => setSelfPets(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Intra-long PETs (&gt;8 kb)</span><input aria-label="Intra-long PETs" value={intraPets} onChange={(e) => setIntraPets(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Inter-chromosomal PETs</span><input aria-label="Inter-chromosomal PETs" value={interPets} onChange={(e) => setInterPets(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "cp-anchor-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>ChIP anchor FRiP (%)</span><input aria-label="ChIP anchor FRiP (%)" value={frip} onChange={(e) => setFrip(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>PCR duplication (%)</span><input aria-label="PCR duplication (%)" value={dupPct} onChange={(e) => setDupPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>PET-2+ interaction clusters</span><input aria-label="PET-2+ interaction clusters" value={clusters} onChange={(e) => setClusters(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="cp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cp-output">
              {tab === "cp-ligation-mix" && mixRes.ok && `Samples=${String(mixRes.sampleCount)} · Linker=${mixRes.totalLinkerPmol.toFixed(0)}pmol · Ab=${mixRes.totalAntibodyUg.toFixed(1)}ug · ${mixRes.verdict}`}
              {tab === "cp-pet-qc" && petRes.ok && `IntraLong=${petRes.intraLongPct.toFixed(1)}% · Ratio=${petRes.intraToInterRatio.toFixed(2)}x · ${petRes.verdict}`}
              {tab === "cp-anchor-qc" && ancRes.ok && `FRiP=${ancRes.anchorFripPct.toFixed(1)}% · Clusters=${String(ancRes.pet2PlusClusters)} · ${ancRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="cp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
