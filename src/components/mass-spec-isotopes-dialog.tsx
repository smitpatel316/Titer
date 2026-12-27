// LC-MS Molecular Formula, ESI Adducts & Isotope Pattern Dialog (Roadmap D4-36).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeEsiAdducts,
  computeIsotopePattern,
  parseMolecularFormula,
} from "../lib/mass-spec-isotopes";

export function MassSpecIsotopesDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"formula" | "adducts" | "isotopes">("formula");
  const [formula, setFormula] = useState("C8H10N4O2");

  const formOut = useMemo(() => parseMolecularFormula(formula), [formula]);
  const addOut = useMemo(
    () => (formOut.ok ? computeEsiAdducts(formOut.monoisotopicMass) : formOut),
    [formOut],
  );
  const isoOut = useMemo(() => computeIsotopePattern(formula), [formula]);

  const activeResult = tab === "formula" ? formOut : tab === "adducts" ? addOut : isoOut;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="LC-MS Exact Mass, ESI Adducts & Isotope Pattern"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="msi-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1" role="tablist" aria-label="LC-MS formula calculator">
            {(
              [
                ["formula", "Exact Mass / DBE"],
                ["adducts", "ESI Adducts"],
                ["isotopes", "Isotope Pattern"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                data-testid={`msi-tab-${id}`}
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
          <label className="flex items-center gap-1 text-secondary">
            <span>Formula</span>
            <input
              data-testid="msi-formula-input"
              value={formula}
              onChange={(e) => setFormula(e.target.value)}
              className="w-36 rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
            />
          </label>
        </div>

        {!activeResult.ok ? (
          <div role="alert" data-testid="msi-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "formula" && formOut.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Monoisotopic Mass</div>
              <div data-testid="msi-mass" className="text-regular-strong text-primary">
                {formOut.monoisotopicMass.toFixed(4)} Da
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">DBE (RDB)</div>
              <div data-testid="msi-dbe" className="text-regular-strong text-primary">
                {formOut.dbe.toFixed(1)}
              </div>
            </div>
          </div>
        ) : tab === "adducts" && addOut.ok ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">[M+H]⁺</div>
              <div data-testid="msi-mh-pos" className="text-regular-strong text-primary">
                {addOut.adducts[0].mz.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">[M+Na]⁺</div>
              <div data-testid="msi-mna" className="text-regular-strong text-primary">
                {addOut.adducts[1].mz.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">[M−H]⁻</div>
              <div data-testid="msi-mh-neg" className="text-regular-strong text-primary">
                {addOut.adducts[5].mz.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">[M+Cl]⁻</div>
              <div data-testid="msi-mcl" className="text-regular-strong text-primary">
                {addOut.adducts[6].mz.toFixed(4)}
              </div>
            </div>
          </div>
        ) : isoOut.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">M</div>
              <div data-testid="msi-m0" className="text-regular-strong text-primary">
                {isoOut.m0Pct.toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">M+1</div>
              <div data-testid="msi-m1" className="text-regular-strong text-primary">
                {isoOut.m1Pct.toFixed(2)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">M+2</div>
              <div data-testid="msi-m2" className="text-regular-strong text-primary">
                {isoOut.m2Pct.toFixed(2)}%
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
