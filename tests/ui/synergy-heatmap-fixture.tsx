import { createRoot } from "react-dom/client";
import { computeDrugSynergy, type SynergyInput } from "../../src/stats/grouped/drug-synergy";
import { buildSynergyHeatmapData } from "../../src/views/graphs/synergy-heatmap";

const input: SynergyInput = {
  dosesA: [0, 0.1, 1, 10],
  dosesB: [0, 0.1, 1, 10],
  responseType: "inhibition",
  matrix: [
    [0, 5, 18, 42],
    [4, 22, 48, 68],
    [16, 46, 76, 89],
    [40, 66, 88, 96],
  ],
};

const result = computeDrugSynergy(input);
if ("error" in result) throw new Error(result.error);
const hm = buildSynergyHeatmapData(input, result, {
  model: "bliss",
  palette: "okabe-diverging",
  drugAName: "Drug A",
  drugBName: "Drug B",
  unitA: "µM",
  unitB: "µM",
});

function SynergyPreview() {
  return (
    <main>
      <h1>{hm.classification}</h1>
      <p id="bounds">{`${hm.zMin}..${hm.zMax}`}</p>
      <p id="peak">{hm.peakSynergy ? `${hm.peakSynergy.labelA}x${hm.peakSynergy.labelB}` : "none"}</p>
      <table>
        <tbody>
          {hm.textMatrix.map((row, r) => (
            <tr key={hm.yLabels[r]}>
              {row.map((cell, c) => (
                <td key={`${r}-${c}`}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<SynergyPreview />);
