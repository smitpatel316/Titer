import { createRoot } from "react-dom/client";
import { MargalefMenhinickRichnessPanel } from "../../src/components/margalef-menhinick-richness-panel";
createRoot(document.getElementById("root")!).render(<MargalefMenhinickRichnessPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
