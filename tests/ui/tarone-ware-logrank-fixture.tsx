import { createRoot } from "react-dom/client";
import { TaroneWareLogrankPanel } from "../../src/components/tarone-ware-logrank-panel";
createRoot(document.getElementById("root")!).render(<TaroneWareLogrankPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
