// Cell Viability %, Cytotoxicity & SSMD / Z'-Factor Assay QC Dialog (Roadmap D4-17).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeViabilityAssay,
  type ViabilityAssayResult,
} from "../lib/viability-assay";

function parseStrictList(raw: string): number[] | { error: string } {
  const tokens = raw.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
  const out: number[] = [];
  for (const tok of tokens) {
    const n = Number(tok);
    if (!Number.isFinite(n)) return { error: `Invalid numeric token "${tok}".` };
    out.push(n);
  }
  return out;
}

export function ViabilityAssayDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData, result: ViabilityAssayResult) => void;
}) {
  const [blankText, setBlankText] = useState("100, 104, 96, 100");
  const [vehText, setVehText] = useState("1000, 1020, 980, 1000");
  const [s1Text, setS1Text] = useState("540, 560, 550");
  const [s2Text, setS2Text] = useState("190, 185, 195");

  const result = useMemo(() => {
    const blanks = parseStrictList(blankText);
    if ("error" in blanks) return blanks;
    const veh = parseStrictList(vehText);
    if ("error" in veh) return veh;
    const s1 = parseStrictList(s1Text);
    if ("error" in s1) return s1;
    const s2 = parseStrictList(s2Text);
    if ("error" in s2) return s2;
    return analyzeViabilityAssay({
      blankControls: blanks,
      vehicleControls: veh,
      samples: [
        { name: "Drug 1 µM", readings: s1 },
        { name: "Drug 10 µM", readings: s2 },
      ],
    });
  }, [blankText, vehText, s1Text, s2Text]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Cell Viability, Cytotoxicity & SSMD / Z' QC"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable ? (
          <Button
            variant="accent"
            data-testid="va-create-table"
            disabled={"error" in result}
            onClick={() => {
              if (!("error" in result)) onCreateTable(result.table, result);
            }}
          >
            Create Viability Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="flex flex-col gap-1 text-secondary">
            <span>Blank (0%)</span>
            <input data-testid="va-blank" value={blankText} onChange={(e) => setBlankText(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
          </label>
          <label className="flex flex-col gap-1 text-secondary">
            <span>Vehicle (100%)</span>
            <input data-testid="va-veh" value={vehText} onChange={(e) => setVehText(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
          </label>
          <label className="flex flex-col gap-1 text-secondary">
            <span>Drug 1 µM</span>
            <input data-testid="va-s1" value={s1Text} onChange={(e) => setS1Text(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
          </label>
          <label className="flex flex-col gap-1 text-secondary">
            <span>Drug 10 µM</span>
            <input data-testid="va-s2" value={s2Text} onChange={(e) => setS2Text(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
          </label>
        </div>

        {"error" in result ? (
          <p data-testid="va-error" className="text-support-red">{result.error}</p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Z&apos;-factor</div>
                <div data-testid="va-zprime" className="text-regular-strong text-primary">
                  {result.zPrime.toFixed(3)}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">SSMD (grade)</div>
                <div data-testid="va-ssmd" className="text-regular-strong text-primary">
                  {result.ssmd.toFixed(1)} ({result.ssmdGrade})
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">S / B ratio</div>
                <div data-testid="va-sb" className="text-regular-strong text-primary">
                  {result.signalToBackground !== null ? `${result.signalToBackground.toFixed(1)}×` : "—"}
                </div>
              </div>
            </div>

            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-separator text-secondary">
                  <th className="py-1">Sample</th>
                  <th className="py-1">Viability (%)</th>
                  <th className="py-1">Cytotoxicity (%)</th>
                  <th className="py-1">%CV</th>
                </tr>
              </thead>
              <tbody>
                {result.samples.map((s) => (
                  <tr key={s.name} data-testid={`va-row-${s.name.replace(/\s+/g, "-")}`} className="border-b border-separator/50">
                    <td className="py-1 text-primary">{s.name}</td>
                    <td className="py-1 font-medium text-primary">{s.viabilityPct.toFixed(1)}%</td>
                    <td className="py-1">{s.cytotoxicityPct.toFixed(1)}%</td>
                    <td className="py-1">{s.cvPct !== null ? `${s.cvPct.toFixed(1)}%` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </Dialog>
  );
}
