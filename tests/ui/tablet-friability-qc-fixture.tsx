import { useState } from "react"; import { createRoot } from "react-dom/client"; import { TabletFriabilityDialog } from "../../src/components/tablet-friability-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><TabletFriabilityDialog open={true} onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
