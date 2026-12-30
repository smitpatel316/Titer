import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp35SampleMatrixEqPanel } from "../../src/components/clsi-ep35-sample-matrix-eq-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp35SampleMatrixEqPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
