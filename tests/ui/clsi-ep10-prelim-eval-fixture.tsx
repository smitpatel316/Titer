import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp10PrelimEvalPanel } from "../../src/components/clsi-ep10-prelim-eval-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp10PrelimEvalPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
