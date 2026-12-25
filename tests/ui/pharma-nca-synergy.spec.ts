import { expect, test } from "./fixtures";
import { runNcaPk } from "../../src/stats/xy/nca-pk";
import { computeDrugSynergy } from "../../src/stats/grouped/drug-synergy";

test("NCA PK and Drug Synergy engines run accurately in browser runtime", async () => {
  const times = [0, 1, 2, 4, 8];
  const concs = times.map((t) => 100 * Math.exp(-0.2 * t));
  const pk = runNcaPk(times, concs, { dose: 1000, route: "iv-bolus" });
  expect("error" in pk).toBe(false);
  if (!("error" in pk)) {
    expect(Math.abs(pk.lambdaZ - 0.2)).toBeLessThan(1e-10);
    expect(Math.abs(pk.aucInfObs - 500)).toBeLessThan(1e-8);
  }

  const doses = [0, 1, 10];
  const syn = computeDrugSynergy({
    dosesA: doses,
    dosesB: doses,
    matrix: [
      [0, 20, 50],
      [20, 55, 85],
      [50, 85, 96],
    ],
  });
  expect("error" in syn).toBe(false);
  if (!("error" in syn)) {
    expect(syn.bliss.classification).toBe("synergistic");
    expect(syn.hsa.meanScore).toBeGreaterThan(10);
  }
});
