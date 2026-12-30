import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp29TraceabilityPanel } from "../../src/components/clsi-ep29-traceability-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp29TraceabilityPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
