import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp25ReagentStabilityPanel } from "../../src/components/clsi-ep25-reagent-stability-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp25ReagentStabilityPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
