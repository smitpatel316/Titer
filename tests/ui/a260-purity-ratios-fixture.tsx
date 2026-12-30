import { useState } from "react"; import { createRoot } from "react-dom/client"; import { A260PurityPanel } from "../../src/components/a260-purity-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><A260PurityPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
