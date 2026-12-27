// 3D Organoid & Spheroid Volume, TGI & Matrigel Dome Dialog (Roadmap D4-49).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeGrowthTgi,
  computeMatrigelDomes,
  computeSpheroidVolume,
  parseStrictFinite,
} from "../lib/organoid-spheroid-calc";

export function OrganoidSpheroidDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"volume" | "tgi" | "matrigel">("volume");
  const [lenText, setLenText] = useState("200");
  const [widText, setWidText] = useState("200");

  const [tv0Text, setTv0Text] = useState("100");
  const [tvfText, setTvfText] = useState("200");
  const [cv0Text, setCv0Text] = useState("100");
  const [cvfText, setCvfText] = useState("300");
  const [daysText, setDaysText] = useState("7");

  const [domesText, setDomesText] = useState("12");
  const [domeVolText, setDomeVolText] = useState("50");
  const [orgPerDomeText, setOrgPerDomeText] = useState("100");
  const [overageText, setOverageText] = useState("10");

  const volRes = useMemo(() => {
    const lengthUm = parseStrictFinite(lenText);
    const widthUm = parseStrictFinite(widText);
    if (lengthUm === null || widthUm === null) {
      return { ok: false as const, error: "Length and width are required." };
    }
    return computeSpheroidVolume({ lengthUm, widthUm });
  }, [lenText, widText]);

  const tgiRes = useMemo(() => {
    const treatedV0 = parseStrictFinite(tv0Text);
    const treatedVf = parseStrictFinite(tvfText);
    const controlV0 = parseStrictFinite(cv0Text);
    const controlVf = parseStrictFinite(cvfText);
    const days = parseStrictFinite(daysText);
    if (
      treatedV0 === null ||
      treatedVf === null ||
      controlV0 === null ||
      controlVf === null ||
      days === null
    ) {
      return { ok: false as const, error: "All growth/TGI inputs are required." };
    }
    return computeGrowthTgi({ treatedV0, treatedVf, controlV0, controlVf, days });
  }, [tv0Text, tvfText, cv0Text, cvfText, daysText]);

  const matRes = useMemo(() => {
    const domes = parseStrictFinite(domesText);
    const domeVolUl = parseStrictFinite(domeVolText);
    const organoidsPerDome = parseStrictFinite(orgPerDomeText);
    const overagePct = parseStrictFinite(overageText);
    if (domes === null || domeVolUl === null || organoidsPerDome === null || overagePct === null) {
      return { ok: false as const, error: "All Matrigel dome inputs are required." };
    }
    return computeMatrigelDomes({ domes, domeVolUl, organoidsPerDome, overagePct });
  }, [domesText, domeVolText, orgPerDomeText, overageText]);

  const activeResult = tab === "volume" ? volRes : tab === "tgi" ? tgiRes : matRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="3D Organoid & Spheroid Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="org-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Organoid calculators">
          {(
            [
              ["volume", "Spheroid Volume"],
              ["tgi", "Growth & TGI"],
              ["matrigel", "Matrigel Domes"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`org-tab-${id}`}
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

        {tab === "volume" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Major Axis L (µm)</span>
              <input
                data-testid="org-len"
                value={lenText}
                onChange={(e) => setLenText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Minor Axis W (µm)</span>
              <input
                value={widText}
                onChange={(e) => setWidText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "tgi" && (
          <div className="grid grid-cols-5 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Treated V₀</span>
              <input
                value={tv0Text}
                onChange={(e) => setTv0Text(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Treated V_f</span>
              <input
                value={tvfText}
                onChange={(e) => setTvfText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Control V₀</span>
              <input
                value={cv0Text}
                onChange={(e) => setCv0Text(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Control V_f</span>
              <input
                value={cvfText}
                onChange={(e) => setCvfText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Days</span>
              <input
                value={daysText}
                onChange={(e) => setDaysText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {tab === "matrigel" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Domes</span>
              <input
                value={domesText}
                onChange={(e) => setDomesText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Vol / Dome (µL)</span>
              <input
                value={domeVolText}
                onChange={(e) => setDomeVolText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Organoids / Dome</span>
              <input
                value={orgPerDomeText}
                onChange={(e) => setOrgPerDomeText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Overage (%)</span>
              <input
                value={overageText}
                onChange={(e) => setOverageText(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="org-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : tab === "volume" && volRes.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Volume</div>
              <div data-testid="org-vol" className="text-regular-strong text-primary">
                {volRes.volumeNl.toFixed(2)} nL
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Equiv. Diameter</div>
              <div className="text-regular-strong text-primary">
                {volRes.equivDiamUm.toFixed(1)} µm
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Aspect Ratio</div>
              <div className="text-regular-strong text-primary">
                {volRes.aspectRatio.toFixed(2)}
              </div>
            </div>
          </div>
        ) : tab === "tgi" && tgiRes.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">TGI %</div>
              <div data-testid="org-tgi" className="text-regular-strong text-primary">
                {tgiRes.tgiPct.toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Control Doubling</div>
              <div className="text-regular-strong text-primary">
                {tgiRes.controlDoublingDays.toFixed(2)} d
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Fold (T / C)</div>
              <div className="text-regular-strong text-primary">
                {tgiRes.treatedFold.toFixed(2)}× / {tgiRes.controlFold.toFixed(2)}×
              </div>
            </div>
          </div>
        ) : tab === "matrigel" && matRes.ok ? (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Total Matrigel</div>
              <div data-testid="org-matrigel" className="text-regular-strong text-primary">
                {matRes.totalMatrigelUl.toFixed(0)} µL
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Total Organoids</div>
              <div className="text-regular-strong text-primary">
                {matRes.totalOrganoids}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Density</div>
              <div className="text-regular-strong text-primary">
                {matRes.concPerMl.toFixed(0)} / mL
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
