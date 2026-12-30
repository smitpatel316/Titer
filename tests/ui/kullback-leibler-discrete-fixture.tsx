import { createRoot } from "react-dom/client";
import { KullbackLeiblerDiscretePanel } from "../../src/components/kullback-leibler-discrete-panel";
createRoot(document.getElementById("root")!).render(<KullbackLeiblerDiscretePanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
