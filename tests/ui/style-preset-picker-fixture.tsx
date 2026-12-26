import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  StylePresetPicker,
  type StylePresetTargetGraph,
} from "../../src/components/style-preset-picker";
import { DEFAULT_GRAPH_OPTIONS } from "../../src/store/types";

const INITIAL_GRAPHS: StylePresetTargetGraph[] = [
  { id: "g1", name: "Panel A", options: { ...DEFAULT_GRAPH_OPTIONS, fontSize: 12 } },
  { id: "g2", name: "Panel B", options: { ...DEFAULT_GRAPH_OPTIONS, fontSize: 12 } },
];

function Fixture() {
  const [graphs, setGraphs] = useState<StylePresetTargetGraph[]>(INITIAL_GRAPHS);
  const [imported, setImported] = useState("none");

  return (
    <main>
      <StylePresetPicker
        open
        onClose={() => undefined}
        graphs={graphs}
        onApplyPreset={({ result }) => {
          const map = new Map(result.updated.map((g) => [g.id, g]));
          setGraphs((prev) => prev.map((g) => map.get(g.id) ?? g));
        }}
        onUndoApply={(prevById) => {
          setGraphs((prev) =>
            prev.map((g) => (prevById[g.id] ? { ...g, options: prevById[g.id]! } : g)),
          );
        }}
        onImportPreset={(p) => setImported(p.id)}
      />
      <p id="sizes">{graphs.map((g) => `${g.id}:${g.options.fontSize}`).join(",")}</p>
      <p id="imported">{imported}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
