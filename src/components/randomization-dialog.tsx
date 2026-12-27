// Seeded Block Randomization & Sample Blinding Codebook Dialog (Roadmap D4-16).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  generateRandomizationPlan,
  type RandomizationPlanResult,
} from "../lib/randomization-blinding";

export function RandomizationDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (
    table: TableData,
    kind: "master" | "blinded",
    plan: RandomizationPlanResult,
  ) => void;
}) {
  const [armsText, setArmsText] = useState("Control, Treated");
  const [strataText, setStrataText] = useState("Female, Male");
  const [nPerArm, setNPerArm] = useState("6");
  // Random default seed (B16), displayed so the plan stays reproducible;
  // the old fixed 42 made default allocations predictable by anyone.
  const [seed, setSeed] = useState(() => String(Math.floor(Math.random() * 2 ** 31)));
  const [initialSeed] = useState(() => seed);
  const [blockSizeText, setBlockSizeText] = useState("");
  const edited =
    armsText !== "Control, Treated" || strataText !== "Female, Male" ||
    nPerArm !== "6" || seed !== initialSeed || blockSizeText !== "";

  const result = useMemo(
    () =>
      generateRandomizationPlan({
        arms: armsText.split(","),
        strata: strataText.split(","),
        nPerArm: Number(nPerArm),
        seed: Number(seed),
        blockSize: blockSizeText.trim() ? Number(blockSizeText) : undefined,
      }),
    [armsText, strataText, nPerArm, seed, blockSizeText],
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Block Randomization & Blinding Codebook"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable ? (
          <div className="flex gap-2">
            <Button
              data-testid="rnd-export-blinded"
              disabled={"error" in result || !edited}
              onClick={() => {
                if (!("error" in result)) {
                  onCreateTable(result.blindedSheetTable, "blinded", result);
                }
              }}
            >
              Export Blinded Sheet
            </Button>
            <Button
              variant="accent"
              data-testid="rnd-export-master"
              disabled={"error" in result || !edited}
              onClick={() => {
                if (!("error" in result)) {
                  onCreateTable(result.masterKeyTable, "master", result);
                }
              }}
            >
              Export Master Key
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        {!edited && <p data-testid="rnd-sample-note" className="text-secondary">{"Worked example data — edit the inputs to use your own data. Export is disabled until edited."}</p>}
        <p className="text-secondary">
          The seed is randomly generated and shown for reproducibility — keep it and the master key
          concealed from enrolling staff. A fixed block size makes the last assignment in each block
          predictable once the others are known; consider varying block sizes across strata.
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <label className="flex flex-col gap-1 text-secondary">
            <span>Arms (comma-sep.)</span>
            <input data-testid="rnd-arms" value={armsText} onChange={(e) => setArmsText(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
          </label>
          <label className="flex flex-col gap-1 text-secondary">
            <span>Strata (opt.)</span>
            <input data-testid="rnd-strata" value={strataText} onChange={(e) => setStrataText(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
          </label>
          <label className="flex flex-col gap-1 text-secondary">
            <span>n / arm / stratum</span>
            <input data-testid="rnd-n" type="number" min="1" value={nPerArm} onChange={(e) => setNPerArm(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
          </label>
          <label className="flex flex-col gap-1 text-secondary">
            <span>Seed (random default)</span>
            <input data-testid="rnd-seed" type="number" value={seed} onChange={(e) => setSeed(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
          </label>
          <label className="flex flex-col gap-1 text-secondary">
            <span>Block size (blank = auto)</span>
            <input data-testid="rnd-block-size" type="number" min="2" value={blockSizeText} onChange={(e) => setBlockSizeText(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
          </label>
        </div>

        {"error" in result ? (
          <p role="alert" data-testid="rnd-error" className="text-support-red">
            {result.error}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Total subjects</div>
                <div data-testid="rnd-total" className="text-regular-strong text-primary">
                  {result.totalSubjects}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Block size</div>
                <div data-testid="rnd-block" className="text-regular-strong text-primary">
                  {result.blockSize}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Strata</div>
                <div className="text-regular-strong text-primary">
                  {result.strata.join(", ")}
                </div>
              </div>
            </div>

            <p className="text-secondary">Master-key preview (first 6 rows) — conceal from enrolling staff:</p>
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-separator text-secondary">
                  <th scope="col" className="py-1">Subject</th>
                  <th scope="col" className="py-1">Blind ID</th>
                  <th scope="col" className="py-1">Stratum</th>
                  <th scope="col" className="py-1">Block</th>
                  <th scope="col" className="py-1">Arm</th>
                </tr>
              </thead>
              <tbody>
                {result.assignments.slice(0, 6).map((a) => (
                  <tr key={a.subject} className="border-b border-separator/50">
                    <td className="py-1">{a.subject}</td>
                    <td className="py-1 font-mono text-primary">{a.blindId}</td>
                    <td className="py-1">{a.stratum}</td>
                    <td className="py-1">{a.block}</td>
                    <td className="py-1 text-primary">{a.arm}</td>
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
