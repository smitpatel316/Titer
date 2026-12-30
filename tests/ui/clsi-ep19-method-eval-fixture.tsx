import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp19MethodEvalPanel } from "../../src/components/clsi-ep19-method-eval-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp19MethodEvalPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
