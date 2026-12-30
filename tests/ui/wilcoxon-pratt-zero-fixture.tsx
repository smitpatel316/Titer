import { useState } from "react"; import { createRoot } from "react-dom/client"; import { WilcoxonPrattZeroPanel } from "../../src/components/wilcoxon-pratt-zero-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><WilcoxonPrattZeroPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
