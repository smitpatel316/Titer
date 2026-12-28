// MALDI / ESI Mass Spec Adduct & ppm Error Dialog (Roadmap D4-72).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeChargeLadder,
  computeMsAdducts,
  computePpmError,
  parseStrictFinite,
} from "../lib/maldi-ms-adduct-calc";

export function MaldiMsAdductDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"ladder" | "adducts" | "ppm">("ladder");

  const [massText, setMassText] = useState("1000.0");
  const [polarity, setPolarity] = useState<"positive" | "negative">("positive");

  const [obsMzText, setObsMzText] = useState("1000.005");
  const [theoMzText, setTheoMzText] = useState("1000.000");

  const ladderRes = useMemo(() => {
    const M = parseStrictFinite(massText);
    if (M === null) return { ok: false as const, error: "Neutral mass M is required." };
    return computeChargeLadder({ neutralMassDa: M, polarity });
  }, [massText, polarity]);

  const adductRes = useMemo(() => {
    const M = parseStrictFinite(massText);
    if (M === null) return { ok: false as const, error: "Neutral mass M is required." };
    return computeMsAdducts({ neutralMassDa: M });
  }, [massText]);

  const ppmRes = useMemo(() => {
    const obs = parseStrictFinite(obsMzText);
    const theo = parseStrictFinite(theoMzText);
    if (obs === null || theo === null) {
      return { ok: false as const, error: "Observed and theoretical m/z are required." };
    }
    return computePpmError({ obsMz: obs, theoMz: theo });
  }, [obsMzText, theoMzText]);

  const activeResult = tab === "ladder" ? ladderRes : tab === "adducts" ? adductRes : ppmRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="MALDI / ESI Mass Spec Adducts & ppm Error"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="ms-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Mass spec calculators">
          {(
            [
              ["ladder", "Charge Ladder (z=1–6)"],
              ["adducts", "Common Adducts"],
              ["ppm", "ppm Mass Error"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`ms-tab-${id}`}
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

        {(tab === "ladder" || tab === "adducts") && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Neutral Mass M (Da)</span>
              <input data-testid="ms-mass" value={massText} onChange={(e) => setMassText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            {tab === "ladder" && (
              <label className="flex flex-col gap-1 text-secondary">
                <span>Polarity</span>
                <select
                  data-testid="ms-polarity"
                  value={polarity}
                  onChange={(e) => setPolarity(e.target.value as "positive" | "negative")}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                >
                  <option value="positive">Positive ([M+zH]z+)</option>
                  <option value="negative">Negative ([M−zH]z−)</option>
                </select>
              </label>
            )}
          </div>
        )}

        {tab === "ppm" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Observed m/z</span>
              <input data-testid="ms-obs" value={obsMzText} onChange={(e) => setObsMzText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Theoretical m/z</span>
              <input data-testid="ms-theo" value={theoMzText} onChange={(e) => setTheoMzText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="ms-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "ladder" && ladderRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">z = 1</div>
                  <div data-testid="ms-z1" className="text-regular-strong text-primary">
                    {ladderRes.rows[0].mz.toFixed(4)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">z = 2</div>
                  <div data-testid="ms-z2" className="text-regular-strong text-primary">
                    {ladderRes.rows[1].mz.toFixed(4)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">z = 6</div>
                  <div className="text-regular-strong text-primary">
                    {ladderRes.rows[5].mz.toFixed(4)}
                  </div>
                </div>
              </>
            )}
            {tab === "adducts" && adductRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">[M+H]+</div>
                  <div data-testid="ms-mh" className="text-regular-strong text-primary">
                    {adductRes.adducts[0].mz.toFixed(4)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">[M+Na]+</div>
                  <div data-testid="ms-mna" className="text-regular-strong text-primary">
                    {adductRes.adducts[1].mz.toFixed(4)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">[M−H]−</div>
                  <div className="text-regular-strong text-primary">
                    {adductRes.adducts[5].mz.toFixed(4)}
                  </div>
                </div>
              </>
            )}
            {tab === "ppm" && ppmRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Mass Error</div>
                  <div data-testid="ms-ppm" className="text-regular-strong text-primary">
                    {ppmRes.ppmError >= 0 ? "+" : ""}
                    {ppmRes.ppmError.toFixed(2)} ppm
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Status</div>
                  <div data-testid="ms-tier" className="text-regular-strong text-primary">
                    {ppmRes.tier}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
