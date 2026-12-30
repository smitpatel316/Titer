import { useState } from "react"; import { createRoot } from "react-dom/client"; import { KappasPrevalencePabakPanel } from "../../src/components/kappas-prevalence-pabak-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><KappasPrevalencePabakPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
