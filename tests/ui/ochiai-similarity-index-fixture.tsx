import { createRoot } from "react-dom/client";
import { OchiaiSimilarityIndexPanel } from "../../src/components/ochiai-similarity-index-panel";
createRoot(document.getElementById("root")!).render(<OchiaiSimilarityIndexPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
