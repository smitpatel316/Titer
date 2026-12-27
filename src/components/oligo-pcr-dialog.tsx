// Nucleic Acid, Primer Tm & PCR Master Mix Calculator Dialog (Roadmap D4-12).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeOligo,
  computePcrMasterMix,
  convertNucleicAcid,
  type NucleicAcidType,
  type PcrMasterMixResult,
} from "../lib/oligo-pcr-calc";

const DEFAULT_PCR_COMPONENTS = [
  { name: "2× Master Mix", perRxnUl: 12.5 },
  { name: "Forward primer (10 µM)", perRxnUl: 1.0 },
  { name: "Reverse primer (10 µM)", perRxnUl: 1.0 },
  { name: "Template DNA", perRxnUl: 2.0 },
];

export function OligoPcrDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData, result: PcrMasterMixResult) => void;
}) {
  const [tab, setTab] = useState<"oligo" | "convert" | "pcr">("oligo");
  const [seq, setSeq] = useState("ATGGCTAGCATGCTAGCTAA");
  const [saltMm, setSaltMm] = useState("50");
  const [naKind, setNaKind] = useState<NucleicAcidType>("dsdna");
  const [lengthBp, setLengthBp] = useState("1000");
  const [massNg, setMassNg] = useState("100");
  const [reactions, setReactions] = useState("10");
  const [overagePct, setOveragePct] = useState("10");

  const oligo = useMemo(() => analyzeOligo(seq, Number(saltMm)), [seq, saltMm]);
  const conv = useMemo(
    () => convertNucleicAcid({ kind: naKind, length: Number(lengthBp), massNg: Number(massNg) }),
    [naKind, lengthBp, massNg],
  );
  const pcr = useMemo(
    () =>
      computePcrMasterMix({
        reactions: Number(reactions),
        rxnVolumeUl: 25,
        overagePct: Number(overagePct),
        components: DEFAULT_PCR_COMPONENTS,
      }),
    [reactions, overagePct],
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Nucleic Acid, Primer Tm & PCR Master Mix"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && tab === "pcr" ? (
          <Button
            variant="accent"
            data-testid="pcr-create-table"
            disabled={"error" in pcr}
            onClick={() => {
              if (!("error" in pcr)) onCreateTable(pcr.table, pcr);
            }}
          >
            Create Master Mix Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Calculator tab">
          {(
            [
              ["oligo", "Primer Tm / MW"],
              ["convert", "ng ↔ pmol / Copies"],
              ["pcr", "PCR Master Mix"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`op-tab-${id}`}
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

        {tab === "oligo" && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <label className="col-span-2 flex flex-col gap-1 text-secondary">
                <span>Sequence (5&apos; → 3&apos;)</span>
                <input
                  data-testid="oligo-seq"
                  value={seq}
                  onChange={(e) => setSeq(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 font-mono text-primary"
                />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Na⁺ (mM)</span>
                <input
                  data-testid="oligo-salt"
                  type="number"
                  value={saltMm}
                  onChange={(e) => setSaltMm(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
            </div>
            {"error" in oligo ? (
              <p data-testid="oligo-error" className="text-support-red">
                {oligo.error}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Length</div>
                  <div data-testid="oligo-len" className="text-regular-strong text-primary">
                    {oligo.length} nt
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">GC%</div>
                  <div data-testid="oligo-gc" className="text-regular-strong text-primary">
                    {oligo.gcPct.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Salt-adj Tm</div>
                  <div data-testid="oligo-tm" className="text-regular-strong text-primary">
                    {oligo.tmSaltAdjustedC.toFixed(1)} °C
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">MW</div>
                  <div className="text-regular-strong text-primary">
                    {oligo.mwGPerMol.toFixed(1)} g/mol
                  </div>
                </div>
              </div>
            )}
            {/* Sweep 179 A5: engine warnings (e.g. the dU/RNA MW
                caveat) were computed but never shown. */}
            {!("error" in oligo) && oligo.warnings.length > 0 && (
              <div
                role="alert"
                data-testid="oligo-warnings"
                className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-support-red"
              >
                {oligo.warnings.map((warning) => (
                  <p key={warning}>{warning}</p>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "convert" && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1 text-secondary">
                <span>Type</span>
                <select
                  data-testid="conv-kind"
                  value={naKind}
                  onChange={(e) => setNaKind(e.target.value as NucleicAcidType)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                >
                  <option value="dsdna">dsDNA (660)</option>
                  <option value="ssdna">ssDNA (330)</option>
                  <option value="rna">RNA (340)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Length (bp/nt)</span>
                <input
                  data-testid="conv-len"
                  type="number"
                  value={lengthBp}
                  onChange={(e) => setLengthBp(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Mass (ng)</span>
                <input
                  data-testid="conv-mass"
                  type="number"
                  value={massNg}
                  onChange={(e) => setMassNg(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
            </div>
            {"error" in conv ? (
              <p className="text-support-red">{conv.error}</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">pmol</div>
                  <div data-testid="conv-pmol" className="text-regular-strong text-primary">
                    {conv.molesPmol.toFixed(4)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">fmol</div>
                  <div className="text-regular-strong text-primary">
                    {conv.molesFmol.toFixed(1)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Copies</div>
                  <div data-testid="conv-copies" className="text-regular-strong text-primary">
                    {conv.copies.toExponential(2)}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "pcr" && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-secondary">
                <span>Reactions</span>
                <input
                  data-testid="pcr-rxns"
                  type="number"
                  value={reactions}
                  onChange={(e) => setReactions(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Overage (%)</span>
                <input
                  data-testid="pcr-overage"
                  type="number"
                  value={overagePct}
                  onChange={(e) => setOveragePct(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
            </div>
            {"error" in pcr ? (
              <p className="text-support-red">{pcr.error}</p>
            ) : (
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-separator text-secondary">
                    <th className="py-1">Component</th>
                    <th className="py-1">Per Rxn (µL)</th>
                    <th className="py-1">Master Mix ({pcr.effectiveReactions.toFixed(1)}×, µL)</th>
                  </tr>
                </thead>
                <tbody>
                  {pcr.components.map((c) => (
                    <tr key={c.name} className="border-b border-separator/50">
                      <td className="py-1 text-primary">{c.name}</td>
                      <td className="py-1">{c.perRxnUl.toFixed(2)}</td>
                      <td className="py-1 font-medium text-primary">{c.masterMixUl.toFixed(2)}</td>
                    </tr>
                  ))}
                  <tr data-testid="pcr-total">
                    <td className="py-1 font-medium text-primary">Total</td>
                    <td className="py-1">{pcr.rxnVolumeUl.toFixed(2)}</td>
                    <td className="py-1 font-medium text-primary">
                      {pcr.totalMasterMixUl.toFixed(2)}
                    </td>
                  </tr>
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
