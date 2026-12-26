// Laboratory Bio-Unit, Molarity, Stock-Weighing & C1V1 Converter Dialog (Roadmap D4-7).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button, Input } from "../ui/controls";
import {
  ALL_CONC_UNITS,
  computeStockMassMg,
  convertConcentrationSeries,
  solveC1V1,
  type ConcUnit,
} from "../lib/bio-unit-converter";
import { invalidTokensMessage, parseStrictNumberList } from "../lib/strict-numeric-list";

const fmt = (v: number): string => {
  if (v === 0) return "0";
  if (Math.abs(v) >= 1e5 || Math.abs(v) < 1e-3) return v.toExponential(4);
  return String(Number(v.toPrecision(6)));
};

export function BioUnitConverterDialog({
  open,
  onClose,
  onApplySeries,
}: {
  open: boolean;
  onClose: () => void;
  onApplySeries?: (values: (number | null)[], unit: ConcUnit) => void;
}) {
  const [tab, setTab] = useState<"convert" | "prep">("convert");
  const [valuesText, setValuesText] = useState("10, 25, 100");
  const [fromUnit, setFromUnit] = useState<ConcUnit>("ug/mL");
  const [toUnit, setToUnit] = useState<ConcUnit>("uM");
  const [mwText, setMwText] = useState("500");

  // Stock prep & C1V1 state
  const [stockConc, setStockConc] = useState("10");
  const [stockUnit, setStockUnit] = useState<ConcUnit>("mM");
  const [stockVolMl, setStockVolMl] = useState("2");
  const [c1, setC1] = useState("1000");
  const [c2, setC2] = useState("50");
  const [v2Ul, setV2Ul] = useState("500");

  const mwDa = mwText.trim() === "" ? undefined : Number(mwText);
  // Sweep 176 C4: invalid tokens are named and block Apply — a
  // shortened series must never be applied as if it were the input.
  const parsedValues = useMemo(() => parseStrictNumberList(valuesText), [valuesText]);
  const valuesError = invalidTokensMessage(parsedValues.invalid, "Values");
  const converted = useMemo(
    () =>
      valuesError
        ? { error: valuesError }
        : convertConcentrationSeries(parsedValues.values, fromUnit, toUnit, mwDa),
    [valuesError, parsedValues, fromUnit, toUnit, mwDa],
  );

  const stockRes = useMemo(
    () => computeStockMassMg(Number(stockConc), stockUnit, Number(stockVolMl), mwDa),
    [stockConc, stockUnit, stockVolMl, mwDa],
  );

  const c1v1Res = useMemo(
    () => solveC1V1({ c1: Number(c1), c2: Number(c2), v2Ul: Number(v2Ul) }),
    [c1, c2, v2Ul],
  );

  const selectCls =
    "h-7 rounded-md border border-separator bg-control px-2 text-regular text-primary";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Bio-Unit & Molarity Converter"
      size="wide"
      dismissLabel="Close"
      footer={
        tab === "convert" && onApplySeries ? (
          <Button
            variant="accent"
            data-testid="bu-apply"
            disabled={!Array.isArray(converted) || converted.length === 0}
            onClick={() => {
              if (Array.isArray(converted)) onApplySeries(converted, toUnit);
            }}
          >
            Apply Converted Values
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex gap-1.5" role="tablist" aria-label="Converter mode">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "convert"}
            data-testid="bu-tab-convert"
            onClick={() => setTab("convert")}
            className={`rounded-md px-3 py-1.5 text-small-strong ${
              tab === "convert" ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
            }`}
          >
            Concentration Converter
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "prep"}
            data-testid="bu-tab-prep"
            onClick={() => setTab("prep")}
            className={`rounded-md px-3 py-1.5 text-small-strong ${
              tab === "prep" ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
            }`}
          >
            Stock Prep & C1V1
          </button>
        </div>

        <label className="flex flex-wrap items-center gap-2 text-small text-secondary">
          <span>Molecular weight (Da / g·mol⁻¹)</span>
          <Input
            type="number"
            min="0"
            step="any"
            data-testid="bu-mw"
            className="w-28"
            value={mwText}
            onChange={(e) => setMwText(e.target.value)}
          />
        </label>

        {tab === "convert" ? (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-2 text-small sm:grid-cols-3">
              <label className="flex flex-col gap-1">
                <span className="text-secondary">Values (comma or newline)</span>
                <Input data-testid="bu-values" value={valuesText} onChange={(e) => setValuesText(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-secondary">From unit</span>
                <select
                  data-testid="bu-from"
                  className={selectCls}
                  value={fromUnit}
                  onChange={(e) => setFromUnit(e.target.value as ConcUnit)}
                >
                  {ALL_CONC_UNITS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-secondary">To unit</span>
                <select
                  data-testid="bu-to"
                  className={selectCls}
                  value={toUnit}
                  onChange={(e) => setToUnit(e.target.value as ConcUnit)}
                >
                  {ALL_CONC_UNITS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </label>
            </div>

            {!Array.isArray(converted) ? (
              <div
                role="alert"
                data-testid="bu-error"
                className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
              >
                {converted.error}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-md border border-separator">
                <table data-testid="bu-table" className="w-full border-collapse text-left text-small">
                  <thead className="bg-control text-secondary">
                    <tr>
                      <th className="px-2 py-1">Input ({fromUnit})</th>
                      <th className="px-2 py-1">Converted ({toUnit})</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono">
                    {parsedValues.values.map((v, i) => (
                      <tr key={i} className="border-t border-separator">
                        <td className="px-2 py-1 text-secondary">{fmt(v)}</td>
                        <td data-testid={`bu-out-${i}`} className="px-2 py-1 text-primary">
                          {converted[i] !== null ? fmt(converted[i]!) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="rounded-md border border-separator p-2.5 text-small">
              <div className="mb-2 text-small-strong text-primary">Weigh Stock Mass</div>
              <div className="grid grid-cols-3 gap-2">
                <Input type="number" data-testid="bu-stock-conc" value={stockConc} onChange={(e) => setStockConc(e.target.value)} />
                <select className={selectCls} value={stockUnit} onChange={(e) => setStockUnit(e.target.value as ConcUnit)}>
                  {ALL_CONC_UNITS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
                <Input type="number" data-testid="bu-stock-vol" value={stockVolMl} onChange={(e) => setStockVolMl(e.target.value)} />
              </div>
              {"error" in stockRes ? (
                <p role="alert" className="mt-2 text-support-red">{stockRes.error}</p>
              ) : (
                <p data-testid="bu-stock-mass" className="mt-2 font-mono text-primary">
                  Weigh {stockRes.massMg.toFixed(2)} mg ({stockRes.massUg.toFixed(1)} µg)
                </p>
              )}
            </div>

            <div className="rounded-md border border-separator p-2.5 text-small">
              <div className="mb-2 text-small-strong text-primary">C1V1 = C2V2 Dilution</div>
              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-secondary">C1 (stock)</span>
                  <Input type="number" value={c1} onChange={(e) => setC1(e.target.value)} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-secondary">C2 (target)</span>
                  <Input type="number" value={c2} onChange={(e) => setC2(e.target.value)} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-secondary">V2 (µL)</span>
                  <Input type="number" value={v2Ul} onChange={(e) => setV2Ul(e.target.value)} />
                </label>
              </div>
              {"error" in c1v1Res ? (
                <p role="alert" className="mt-2 text-support-red">{c1v1Res.error}</p>
              ) : (
                <p className="mt-2 font-mono text-primary">
                  Add {c1v1Res.v1StockUl.toFixed(2)} µL stock + {c1v1Res.diluentUl.toFixed(2)} µL diluent ({c1v1Res.dilutionFactor.toFixed(1)}×)
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
