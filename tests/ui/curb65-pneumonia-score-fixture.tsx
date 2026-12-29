import { useState } from "react"; import { createRoot } from "react-dom/client"; import { Curb65Dialog } from "../../src/components/curb65-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><Curb65Dialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
