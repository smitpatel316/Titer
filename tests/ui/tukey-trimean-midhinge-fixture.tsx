import { useState } from "react"; import { createRoot } from "react-dom/client"; import { TukeyTrimeanMidhingePanel } from "../../src/components/tukey-trimean-midhinge-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><TukeyTrimeanMidhingePanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
