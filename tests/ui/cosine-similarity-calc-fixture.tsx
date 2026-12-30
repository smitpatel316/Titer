import { createRoot } from "react-dom/client";
import { CosineSimilarityCalcPanel } from "../../src/components/cosine-similarity-calc-panel";
createRoot(document.getElementById("root")!).render(<CosineSimilarityCalcPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
