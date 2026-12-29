import { useState } from "react"; import { createRoot } from "react-dom/client"; import { EffectiveSampleSizePanel } from "../../src/components/effective-sample-size-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><EffectiveSampleSizePanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
