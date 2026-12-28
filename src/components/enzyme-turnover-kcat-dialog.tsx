// Enzyme Turnover (kcat) & Morrison Tight-Binding Dialog (Roadmap D4-74).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeEnzymeKcat,
  computeKcatFromSpecAct,
  computeMorrisonKi,
  parseStrictFinite,
} from "../lib/enzyme-turnover-kcat-calc";

export function EnzymeTurnoverKcatDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"kcat" | "specact" | "morrison">("kcat");

  const [vmax, setVmax] = useState("6");
  const [enzNm, setEnzNm] = useState("10");
  const [kmUm, setKmUm] = useState("5");

  const [specAct, setSpecAct] = useState("120");
  const [mwKda, setMwKda] = useState("60");
  const [nSites, setNSites] = useState("2");

  const [ic50, setIc50] = useState("100");
  const [subUm, setSubUm] = useState("10");
  const [kmM, setKmM] = useState("10");
  const [eM, setEM] = useState("20");

  const kcatRes = useMemo(() => {
    const vals = [vmax, enzNm, kmUm].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "Vmax, [E], and Km are required." };
    }
    const [vv, ve, vk] = vals as number[];
    return computeEnzymeKcat({ vmaxUmPerMin: vv, enzymeNm: ve, kmUm: vk });
  }, [vmax, enzNm, kmUm]);

  const specRes = useMemo(() => {
    const vals = [specAct, mwKda, nSites].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "Specific activity, MW, and sites are required." };
    }
    const [vs, vmw, vn] = vals as number[];
    return computeKcatFromSpecAct({ specActUMg: vs, mwKda: vmw, nSites: vn });
  }, [specAct, mwKda, nSites]);

  const morRes = useMemo(() => {
    const vals = [ic50, subUm, kmM, eM].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "IC50, [S], Km, and [E] are required." };
    }
    const [vi, vs, vk, ve] = vals as number[];
    return computeMorrisonKi({ ic50Nm: vi, substrateUm: vs, kmUm: vk, enzymeNm: ve });
  }, [ic50, subUm, kmM, eM]);

  const activeResult = tab === "kcat" ? kcatRes : tab === "specact" ? specRes : morRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Enzyme Turnover (kcat) & Morrison Tight-Binding"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="kcat-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Enzyme turnover calculators">
          {(
            [
              ["kcat", "kcat / Km"],
              ["specact", "From Spec. Activity"],
              ["morrison", "Morrison Ki"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`kcat-tab-${id}`}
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

        {tab === "kcat" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Vmax (µM/min)</span>
              <input data-testid="kcat-vmax" value={vmax} onChange={(e) => setVmax(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>[E] (nM)</span>
              <input data-testid="kcat-e" value={enzNm} onChange={(e) => setEnzNm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Km (µM)</span>
              <input data-testid="kcat-km" value={kmUm} onChange={(e) => setKmUm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "specact" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Spec. Act (U/mg)</span>
              <input data-testid="kcat-sa" value={specAct} onChange={(e) => setSpecAct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>MW (kDa)</span>
              <input data-testid="kcat-mw" value={mwKda} onChange={(e) => setMwKda(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Active Sites</span>
              <input data-testid="kcat-sites" value={nSites} onChange={(e) => setNSites(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "morrison" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>IC50 (nM)</span>
              <input data-testid="kcat-ic50" value={ic50} onChange={(e) => setIc50(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>[S] (µM)</span>
              <input data-testid="kcat-sub" value={subUm} onChange={(e) => setSubUm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Km (µM)</span>
              <input data-testid="kcat-kmm" value={kmM} onChange={(e) => setKmM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>[E] (nM)</span>
              <input data-testid="kcat-em" value={eM} onChange={(e) => setEM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="kcat-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "kcat" && kcatRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">kcat</div>
                  <div data-testid="kcat-val" className="text-regular-strong text-primary">
                    {kcatRes.kcatPerSec.toFixed(2)} s⁻¹
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">kcat / Km</div>
                  <div data-testid="kcat-eff" className="text-regular-strong text-primary">
                    {kcatRes.effPerMSec.toExponential(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Turnover Time</div>
                  <div className="text-regular-strong text-primary">
                    {kcatRes.turnoverMs.toFixed(1)} ms
                  </div>
                </div>
              </>
            )}
            {tab === "specact" && specRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">kcat (per site)</div>
                  <div data-testid="kcat-sa-val" className="text-regular-strong text-primary">
                    {specRes.kcatPerSec.toFixed(2)} s⁻¹
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">kcat (min⁻¹)</div>
                  <div className="text-regular-strong text-primary">
                    {specRes.kcatPerMin.toFixed(1)}
                  </div>
                </div>
              </>
            )}
            {tab === "morrison" && morRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Cheng–Prusoff Ki</div>
                  <div data-testid="kcat-kicp" className="text-regular-strong text-primary">
                    {morRes.kiCpNm.toFixed(2)} nM
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Morrison Ki*</div>
                  <div data-testid="kcat-kimor" className="text-regular-strong text-primary">
                    {morRes.kiMorrisonNm !== null ? `${morRes.kiMorrisonNm.toFixed(2)} nM` : "—"}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Regime</div>
                  <div data-testid="kcat-tight" className="text-regular-strong text-primary">
                    {morRes.tightBinding ? "Tight-binding" : "Classic"}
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
