import { expect, test } from "./fixtures";
import { binary2x2ToLogOr, runMetaAnalysis } from "../../src/stats/column/meta-analysis";
import { buildFunnelPlotData } from "../../src/views/graphs/funnel-plot";

test("meta-analysis REML and funnel geometry run accurately in browser runtime", async () => {
  const studies = binary2x2ToLogOr([
    { name: "T1", eventsTreat: 4, nTreat: 123, eventsCtrl: 11, nCtrl: 139 },
    { name: "T2", eventsTreat: 6, nTreat: 306, eventsCtrl: 29, nCtrl: 303 },
    { name: "T3", eventsTreat: 62, nTreat: 13598, eventsCtrl: 248, nCtrl: 12867 },
    { name: "T4", eventsTreat: 180, nTreat: 1541, eventsCtrl: 372, nCtrl: 1451 },
  ]);
  const res = runMetaAnalysis(studies, { method: "reml" });
  expect("error" in res).toBe(false);
  if (!("error" in res)) {
    expect(res.estimate).toBeLessThan(0);
    expect(res.i2).toBeGreaterThan(50);
    const funnel = buildFunnelPlotData(studies, res, { show99: true });
    expect(funnel.points.length).toBe(4);
    expect(funnel.yAxisRange[0]).toBeGreaterThan(0);
  }
});
