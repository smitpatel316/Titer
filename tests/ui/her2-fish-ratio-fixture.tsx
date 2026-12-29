import { useState } from "react"; import { createRoot } from "react-dom/client"; import { Her2FishRatioDialog } from "../../src/components/her2-fish-ratio-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><Her2FishRatioDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
