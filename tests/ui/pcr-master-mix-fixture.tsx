import { useState } from "react"; import { createRoot } from "react-dom/client"; import { PcrMasterMixPanel } from "../../src/components/pcr-master-mix-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><PcrMasterMixPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
