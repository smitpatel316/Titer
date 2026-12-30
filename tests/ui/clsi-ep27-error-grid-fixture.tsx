import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp27ErrorGridPanel } from "../../src/components/clsi-ep27-error-grid-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp27ErrorGridPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
