import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp39SurrogateSamplePanel } from "../../src/components/clsi-ep39-surrogate-sample-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp39SurrogateSamplePanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
