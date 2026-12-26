import { useState } from "react";
import { createRoot } from "react-dom/client";
import { AiTurnCard } from "../../src/components/ai-turn-card";
import { summarizeAiTurnDiff, type AiTurnDocumentState } from "../../src/lib/ai-chat-context";

const before: AiTurnDocumentState = {
  activeNodeId: "t1",
  rootOrder: ["t1"],
  childOrder: { t1: [] },
  nodes: { t1: { id: "t1", type: "table", name: "Assay Data", parentId: null, tableType: "column" } },
};
const after: AiTurnDocumentState = {
  activeNodeId: "g1",
  rootOrder: ["t1"],
  childOrder: { t1: ["g1"] },
  nodes: {
    t1: { id: "t1", type: "table", name: "Assay Data", parentId: null, tableType: "column" },
    g1: { id: "g1", type: "graph", name: "Dose Curve", parentId: "t1", graphType: "xy-scatter" },
  },
};
const diff = summarizeAiTurnDiff(before, after);

function Fixture() {
  const [focused, setFocused] = useState("none");
  const [reverted, setReverted] = useState(false);
  return (
    <main>
      <AiTurnCard diff={diff} onFocusNode={setFocused} onRevert={() => setReverted(true)} reverted={reverted} />
      <p id="focused">{focused}</p>
      <p id="reverted">{String(reverted)}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
