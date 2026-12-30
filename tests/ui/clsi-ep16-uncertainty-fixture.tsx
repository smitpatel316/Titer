import { useState } from "react"; import { createRoot } from "react-dom/client"; import { ClsiEp16UncertaintyPanel } from "../../src/components/clsi-ep16-uncertainty-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><ClsiEp16UncertaintyPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
