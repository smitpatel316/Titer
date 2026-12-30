import { useState } from "react"; import { createRoot } from "react-dom/client"; import { MethotrexateLeucovorinPkDialog } from "../../src/components/methotrexate-leucovorin-pk-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><MethotrexateLeucovorinPkDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
