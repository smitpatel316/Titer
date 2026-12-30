import { createRoot } from "react-dom/client";
import { JensenShannonDivergencePanel } from "../../src/components/jensen-shannon-divergence-panel";
createRoot(document.getElementById("root")!).render(<JensenShannonDivergencePanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
