// Fed-Batch Bioreactor Feed, IVCD/qP & Osmolality Dialog (Roadmap D4-51).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeExponentialFeed,
  computeIvcdQp,
  computeOsmolalityBalance,
  parseStrictFinite,
  parseVcdPoints,
} from "../lib/fed-batch-bioreactor-calc";

const DEFAULT_VCD = "0, 0.5\n2, 2.5\n4, 10.0\n6, 12.0\n8, 10.0\n10, 8.0";

export function FedBatchBioreactorDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"feed" | "qp" | "osm">("feed");
  const [x0Text, setX0Text] = useState("2");
  const [v0Text, setV0Text] = useState("10");
  const [muText, setMuText] = useState("0.05");
  const [yieldText, setYieldText] = useState("0.5");
  const [sfText, setSfText] = useState("200");
  const [durText, setDurText] = useState("20");

  const [vcdText, setVcdText] = useState(DEFAULT_VCD);
  const [titerText, setTiterText] = useState("1800");

  const [cVolText, setCVolText] = useState("10");
  const [cOsmText, setCOsmText] = useState("300");
  const [fVolText, setFVolText] = useState("2");
  const [fOsmText, setFOsmText] = useState("1000");

  const feedRes = useMemo(() => {
    const x0GL = parseStrictFinite(x0Text);
    const v0L = parseStrictFinite(v0Text);
    const muPerHr = parseStrictFinite(muText);
    const yieldGPerG = parseStrictFinite(yieldText);
    const feedConcGL = parseStrictFinite(sfText);
    const durationHr = parseStrictFinite(durText);
    if (
      x0GL === null ||
      v0L === null ||
      muPerHr === null ||
      yieldGPerG === null ||
      feedConcGL === null ||
      durationHr === null
    ) {
      return { ok: false as const, error: "All exponential feed inputs are required." };
    }
    return computeExponentialFeed({ x0GL, v0L, muPerHr, yieldGPerG, feedConcGL, durationHr });
  }, [x0Text, v0Text, muText, yieldText, sfText, durText]);

  const qpRes = useMemo(() => {
    const titer = parseStrictFinite(titerText);
    if (titer === null) {
      return { ok: false as const, error: "Final titer is required." };
    }
    const parsed = parseVcdPoints(vcdText);
    if (!parsed.ok) return parsed;
    return computeIvcdQp(parsed.points, titer);
  }, [vcdText, titerText]);

  const osmRes = useMemo(() => {
    const cultureVolL = parseStrictFinite(cVolText);
    const cultureOsm = parseStrictFinite(cOsmText);
    const feedVolL = parseStrictFinite(fVolText);
    const feedOsm = parseStrictFinite(fOsmText);
    if (cultureVolL === null || cultureOsm === null || feedVolL === null || feedOsm === null) {
      return { ok: false as const, error: "All osmolality balance inputs are required." };
    }
    return computeOsmolalityBalance({ cultureVolL, cultureOsm, feedVolL, feedOsm });
  }, [cVolText, cOsmText, fVolText, fOsmText]);

  const activeResult = tab === "feed" ? feedRes : tab === "qp" ? qpRes : osmRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Fed-Batch Bioreactor Feed & qP Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="fb-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Fed-batch calculators">
          {(
            [
              ["feed", "Exponential Feed"],
              ["qp", "IVCD & qP"],
              ["osm", "Osmolality Balance"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`fb-tab-${id}`}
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

        {tab === "feed" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>X₀ (g/L)</span>
              <input
                data-testid="fb-x0"
                value={x0Text}
                onChange={(e) => setX0Text(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>V₀ (L)</span>
              <input
                value={v0Text}
                onChange={(e) => setV0Text(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>μ (h⁻¹)</span>
              <input
                value={muText}
                onChange={(e) => setMuText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Yield Y_X/S</span>
              <input
                value={yieldText}
                onChange={(e) => setYieldText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Feed S_f (g/L)</span>
              <input
                value={sfText}
                onChange={(e) => setSfText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Duration (h)</span>
              <input
                value={durText}
                onChange={(e) => setDurText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "qp" && (
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-secondary">
              <span>Final Titer (mg/L)</span>
              <input
                value={titerText}
                onChange={(e) => setTiterText(e.target.value)}
                className="w-24 rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Rows: day, VCD (10⁶ cells/mL)</span>
              <textarea
                rows={4}
                value={vcdText}
                onChange={(e) => setVcdText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
              />
            </label>
          </div>
        )}

        {tab === "osm" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Culture Vol (L)</span>
              <input
                value={cVolText}
                onChange={(e) => setCVolText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Culture Osm</span>
              <input
                value={cOsmText}
                onChange={(e) => setCOsmText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Feed Vol (L)</span>
              <input
                value={fVolText}
                onChange={(e) => setFVolText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Feed Osm</span>
              <input
                value={fOsmText}
                onChange={(e) => setFOsmText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="fb-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "feed" && feedRes.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Initial Rate F₀</div>
              <div data-testid="fb-f0" className="text-regular-strong text-primary">
                {(feedRes.f0LPerHr * 1000).toFixed(1)} mL/h
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">End Rate F_end</div>
              <div className="text-regular-strong text-primary">
                {(feedRes.fEndLPerHr * 1000).toFixed(1)} mL/h
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Final Volume</div>
              <div className="text-regular-strong text-primary">
                {feedRes.finalVolL.toFixed(2)} L
              </div>
            </div>
          </div>
        ) : tab === "qp" && qpRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">IVCD</div>
              <div data-testid="fb-ivcd" className="text-regular-strong text-primary">
                {qpRes.ivcd.toFixed(1)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Specific Prod. (qP)</div>
              <div data-testid="fb-qp" className="text-regular-strong text-primary">
                {qpRes.qpPgCellDay.toFixed(1)} pg/cell/d
              </div>
            </div>
          </div>
        ) : tab === "osm" && osmRes.ok ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Final Osmolality</div>
              <div data-testid="fb-osm" className="text-regular-strong text-primary">
                {osmRes.finalOsm.toFixed(1)} mOsm/kg {osmRes.hyperOsmWarning ? "(>400!)" : ""}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Final Volume</div>
              <div className="text-regular-strong text-primary">
                {osmRes.finalVolL.toFixed(2)} L
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
