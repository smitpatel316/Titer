// Plasmid Copy Number & Ligation Dialog (D4-70).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeLigation, computePlasmidCopy, parseStrictFinite } from "../lib/plasmid-copy-ligation-calc";

function Field({ label, testId, value, onChange }: {
  label: string; testId: string; value: string; onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-secondary">
      <span>{label}</span>
      <input data-testid={testId} value={value} onChange={(e) => onChange(e.target.value)}
        className="rounded border border-separator bg-control px-2 py-1 text-primary" />
    </label>
  );
}

export function PlasmidCopyLigationDialog({ open, onClose, onCreateTable }: {
  open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void;
}) {

  const [tab, setTab] = useState<"copy" | "ligation">("copy");
  const [ng, setNg] = useState("100");
  const [lengthBp, setLengthBp] = useState("5000");
  const [volumeUl, setVolumeUl] = useState("10");
  const [vectorNg, setVectorNg] = useState("50");
  const [vectorBp, setVectorBp] = useState("3000");
  const [insertBp, setInsertBp] = useState("1000");
  const [ratio, setRatio] = useState("3");
  const copyRes = useMemo(() => {
    const vals = [ng, lengthBp, volumeUl].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "Mass, length and volume are required." };
    return computePlasmidCopy({ ng: vals[0]!, lengthBp: vals[1]!, volumeUl: vals[2]! });
  }, [ng, lengthBp, volumeUl]);
  const ligRes = useMemo(() => {
    const vals = [vectorNg, vectorBp, insertBp, ratio].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "Vector/insert masses, lengths and ratio are required." };
    return computeLigation({ vectorNg: vals[0]!, vectorBp: vals[1]!, insertBp: vals[2]!, molarRatio: vals[3]! });
  }, [vectorNg, vectorBp, insertBp, ratio]);
  const active = tab === "copy" ? copyRes : ligRes;
  return (
    <Dialog open={open} onClose={onClose} title="Plasmid Copy Number & Ligation Ratio" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? (
        <Button variant="accent" data-testid="plasmid-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>
      ) : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist">
          {([["copy", "Copy number"], ["ligation", "Ligation"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`plasmid-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>
              {label}
            </button>
          ))}
        </div>
        {tab === "copy" && (
          <div className="grid grid-cols-3 gap-2">
            <Field label="DNA mass (ng)" testId="plasmid-ng" value={ng} onChange={setNg} />
            <Field label="Length (bp)" testId="plasmid-bp" value={lengthBp} onChange={setLengthBp} />
            <Field label="Volume (µL)" testId="plasmid-vol" value={volumeUl} onChange={setVolumeUl} />
          </div>
        )}
        {tab === "ligation" && (
          <div className="grid grid-cols-3 gap-2">
            <Field label="Vector (ng)" testId="plasmid-vector-ng" value={vectorNg} onChange={setVectorNg} />
            <Field label="Vector (bp)" testId="plasmid-vector-bp" value={vectorBp} onChange={setVectorBp} />
            <Field label="Insert (bp)" testId="plasmid-insert-bp" value={insertBp} onChange={setInsertBp} />
            <Field label="Insert:vector ratio" testId="plasmid-ratio" value={ratio} onChange={setRatio} />
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="plasmid-error" className="rounded bg-control p-2 text-support-red">{active.error}</div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "copy" && copyRes.ok && (<>
              <div className="rounded bg-control p-2"><div className="text-secondary">Copies</div>
                <div data-testid="plasmid-copies" className="text-regular-strong text-primary">{copyRes.copies.toExponential(3)}</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Copies/µL</div>
                <div data-testid="plasmid-copies-ul" className="text-regular-strong text-primary">{copyRes.copiesPerUl?.toExponential(3)}</div></div>
            </>)}
            {tab === "ligation" && ligRes.ok && (<>
              <div className="rounded bg-control p-2"><div className="text-secondary">Insert needed</div>
                <div data-testid="plasmid-insert-ng" className="text-regular-strong text-primary">{`${ligRes.insertNg.toPrecision(4)} ng`}</div></div>
              <div className="rounded bg-control p-2"><div className="text-secondary">Vector</div>
                <div data-testid="plasmid-vector-fmol" className="text-regular-strong text-primary">{`${ligRes.vectorFmol.toPrecision(4)} fmol`}</div></div>
            </>)}
          </div>
        )}
      </div>
    </Dialog>
  );
}
