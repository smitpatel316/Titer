// Hydrogel Swelling, Crosslink & Mesh Size Dialog (Roadmap D4-158).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHydrogelSwelling, computeHydrogelCrosslink, computeHydrogelMesh, parseStrictFinite } from "../lib/hydrogel-swelling-mesh-calc";

export function HydrogelSwellingMeshDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"swelling" | "crosslink" | "mesh-size">("swelling");
  const [v0, setV0] = useState("5");
  const [v1, setV1] = useState("10000");
  const [v2, setV2] = useState("10000");

  const r0 = useMemo(() => {
    const v = parseStrictFinite(v0);
    return v === null ? { ok: false as const, error: "Swollen mass g (dry 0.5 g) must be a finite number." } : computeHydrogelSwelling({ swollenMassG: v, dryMassG: 0.5 });
  }, [v0]);
  const r1 = useMemo(() => {
    const v = parseStrictFinite(v1);
    return v === null ? { ok: false as const, error: "Shear modulus Pa (310 K) must be a finite number." } : computeHydrogelCrosslink({ shearModulusPa: v });
  }, [v1]);
  const r2 = useMemo(() => {
    const v = parseStrictFinite(v2);
    return v === null ? { ok: false as const, error: "Shear modulus Pa (310 K) must be a finite number." } : computeHydrogelMesh({ shearModulusPa: v });
  }, [v2]);
  const active = tab === "swelling" ? r0 : tab === "crosslink" ? r1 : tab === "mesh-size" ? r2 : r2;

  return (
    <Dialog open={open} onClose={onClose} title="Hydrogel Swelling, Crosslink & Mesh Size" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="hydrogel-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Hydrogel Swelling, Crosslink & Mesh Size">
          {([["swelling", "Swelling"], ["crosslink", "Crosslink"], ["mesh-size", "Mesh Size"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`hydrogel-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "swelling" && <label className="flex flex-col gap-1 text-secondary"><span>Swollen mass g (dry 0.5 g)</span><input data-testid="hydrogel-input-0" value={v0} onChange={(e) => setV0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "crosslink" && <label className="flex flex-col gap-1 text-secondary"><span>Shear modulus Pa (310 K)</span><input data-testid="hydrogel-input-1" value={v1} onChange={(e) => setV1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "mesh-size" && <label className="flex flex-col gap-1 text-secondary"><span>Shear modulus Pa (310 K)</span><input data-testid="hydrogel-input-2" value={v2} onChange={(e) => setV2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="hydrogel-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hydrogel-output">
            {tab === "swelling" && r0.ok && <span>Q={r0.swellingRatio.toFixed(1)}</span>}
            {tab === "crosslink" && r1.ok && <span>nu={r1.crosslinkMolM3.toFixed(2)} mol/m3</span>}
            {tab === "mesh-size" && r2.ok && <span>Mesh={r2.meshNm.toFixed(1)} nm</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
