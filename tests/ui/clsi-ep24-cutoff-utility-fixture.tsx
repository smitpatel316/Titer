import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp24CutoffUtilityPanel } from "../../src/components/clsi-ep24-cutoff-utility-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp24CutoffUtilityPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
