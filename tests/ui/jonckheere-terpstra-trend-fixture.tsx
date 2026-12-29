import { useState } from "react"; import { createRoot } from "react-dom/client"; import { JonckheereTerpstraPanel } from "../../src/components/jonckheere-terpstra-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><JonckheereTerpstraPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
