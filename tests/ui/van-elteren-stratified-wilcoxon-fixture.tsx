import { useState } from "react"; import { createRoot } from "react-dom/client"; import { VanElterenStratifiedWilcoxonPanel } from "../../src/components/van-elteren-stratified-wilcoxon-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><VanElterenStratifiedWilcoxonPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
