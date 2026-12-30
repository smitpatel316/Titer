import { createRoot } from "react-dom/client";
import { TsallisEntropyDiscretePanel } from "../../src/components/tsallis-entropy-discrete-panel";
createRoot(document.getElementById("root")!).render(<TsallisEntropyDiscretePanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
