import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp14CommutabilityPanel } from "../../src/components/clsi-ep14-commutability-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp14CommutabilityPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
