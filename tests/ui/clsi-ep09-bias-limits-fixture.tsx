import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp09BiasLimitsPanel } from "../../src/components/clsi-ep09-bias-limits-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp09BiasLimitsPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
