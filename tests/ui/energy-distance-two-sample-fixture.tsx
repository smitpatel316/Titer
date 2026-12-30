import { createRoot } from "react-dom/client";
import { EnergyDistanceTwoSamplePanel } from "../../src/components/energy-distance-two-sample-panel";
createRoot(document.getElementById("root")!).render(<EnergyDistanceTwoSamplePanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
