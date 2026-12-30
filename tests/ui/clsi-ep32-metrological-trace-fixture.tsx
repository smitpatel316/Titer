import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp32MetrologicalTracePanel } from "../../src/components/clsi-ep32-metrological-trace-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp32MetrologicalTracePanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
