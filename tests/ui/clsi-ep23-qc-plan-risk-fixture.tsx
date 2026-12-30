import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp23QcPlanRiskPanel } from "../../src/components/clsi-ep23-qc-plan-risk-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp23QcPlanRiskPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
