import { useState } from "react"; import { createRoot } from "react-dom/client"; import { PowerDiagnosticSensSpecPanel } from "../../src/components/power-diagnostic-sens-spec-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><PowerDiagnosticSensSpecPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
