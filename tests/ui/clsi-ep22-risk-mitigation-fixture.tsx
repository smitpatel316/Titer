import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp22RiskMitigationPanel } from "../../src/components/clsi-ep22-risk-mitigation-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp22RiskMitigationPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
