import { useState } from "react"; import { createRoot } from "react-dom/client"; import { LiverFibrosisDialog } from "../../src/components/liver-fibrosis-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><LiverFibrosisDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
