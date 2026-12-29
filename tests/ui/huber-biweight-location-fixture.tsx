import { useState } from "react"; import { createRoot } from "react-dom/client"; import { HuberBiweightLocationPanel } from "../../src/components/huber-biweight-location-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><HuberBiweightLocationPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
