import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp34ExtendedDilutionPanel } from "../../src/components/clsi-ep34-extended-dilution-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp34ExtendedDilutionPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
