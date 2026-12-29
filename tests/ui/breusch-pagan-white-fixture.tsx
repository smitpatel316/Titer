import { useState } from "react"; import { createRoot } from "react-dom/client"; import { BreuschPaganWhitePanel } from "../../src/components/breusch-pagan-white-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><BreuschPaganWhitePanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
