import { createRoot } from "react-dom/client";
import { RenyiEntropyDiscretePanel } from "../../src/components/renyi-entropy-discrete-panel";
createRoot(document.getElementById("root")!).render(<RenyiEntropyDiscretePanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
