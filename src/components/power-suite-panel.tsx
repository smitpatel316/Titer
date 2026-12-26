// Multi-Group Power & Sample Size Suite Panel (Roadmap S2-23).
import { useMemo, useState } from "react";
import { computePowerSuite, type PowerTestKind } from "../stats/column/power-suite";

export function PowerSuitePanel() {
  const [kind, setKind] = useState<PowerTestKind>("one-way-anova");
  const [alpha, setAlpha] = useState("0.05");
  const [targetPower, setTargetPower] = useState("0.8");
  const [groupsK, setGroupsK] = useState("3");
  const [cohensF, setCohensF] = useState("0.25");
  const [p1, setP1] = useState("0.6");
  const [p2, setP2] = useState("0.3");
  const [cohensDz, setCohensDz] = useState("0.5");
  const [r, setR] = useState("0.4");

  const result = useMemo(
    () =>
      computePowerSuite({
        kind,
        alpha: Number(alpha),
        targetPower: Number(targetPower),
        groupsK: Number(groupsK),
        cohensF: Number(cohensF),
        p1: Number(p1),
        p2: Number(p2),
        cohensDz: Number(cohensDz),
        r: Number(r),
      }),
    [kind, alpha, targetPower, groupsK, cohensF, p1, p2, cohensDz, r],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Power &amp; Sample Size Suite</h2>
        <select
          data-testid="pw-kind"
          aria-label="Test type"
          value={kind}
          onChange={(e) => setKind(e.target.value as PowerTestKind)}
          className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
        >
          <option value="one-way-anova">One-way ANOVA (Cohen&apos;s f)</option>
          <option value="two-proportion">Two-proportion z-test</option>
          <option value="paired-t">Paired t-test (Cohen&apos;s dz)</option>
          <option value="correlation">Pearson correlation (r)</option>
        </select>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Alpha (α)</span>
          <input
            data-testid="pw-alpha"
            type="number"
            step="0.01"
            value={alpha}
            onChange={(e) => setAlpha(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Target power</span>
          <input
            data-testid="pw-target"
            type="number"
            step="0.05"
            value={targetPower}
            onChange={(e) => setTargetPower(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>

        {kind === "one-way-anova" && (
          <>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Groups (k)</span>
              <input
                data-testid="pw-k"
                type="number"
                min="2"
                value={groupsK}
                onChange={(e) => setGroupsK(e.target.value)}
                className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Cohen&apos;s f</span>
              <input
                data-testid="pw-f"
                type="number"
                step="0.05"
                value={cohensF}
                onChange={(e) => setCohensF(e.target.value)}
                className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
              />
            </label>
          </>
        )}

        {kind === "two-proportion" && (
          <>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Proportion 1</span>
              <input
                data-testid="pw-p1"
                type="number"
                step="0.05"
                value={p1}
                onChange={(e) => setP1(e.target.value)}
                className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
              />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Proportion 2</span>
              <input
                data-testid="pw-p2"
                type="number"
                step="0.05"
                value={p2}
                onChange={(e) => setP2(e.target.value)}
                className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
              />
            </label>
          </>
        )}

        {kind === "paired-t" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Cohen&apos;s dz</span>
            <input
              data-testid="pw-dz"
              type="number"
              step="0.05"
              value={cohensDz}
              onChange={(e) => setCohensDz(e.target.value)}
              className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
            />
          </label>
        )}

        {kind === "correlation" && (
          <label className="flex flex-col gap-1 text-secondary">
            <span>Correlation (r)</span>
            <input
              data-testid="pw-r"
              type="number"
              step="0.05"
              value={r}
              onChange={(e) => setR(e.target.value)}
              className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
            />
          </label>
        )}
      </div>

      {"error" in result ? (
        <p data-testid="pw-error" className="text-support-red">
          {result.error}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Required n</div>
              <div data-testid="pw-req-n" className="text-regular-strong text-primary">
                {result.requiredN ?? ">10000"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Total N</div>
              <div data-testid="pw-total-n" className="text-regular-strong text-primary">
                {result.totalN}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Achieved power</div>
              <div data-testid="pw-achieved" className="text-regular-strong text-primary">
                {(result.achievedPower * 100).toFixed(1)}%
              </div>
            </div>
          </div>
          <p data-testid="pw-summary" className="text-secondary">
            {result.summary}
          </p>
        </div>
      )}
    </section>
  );
}
