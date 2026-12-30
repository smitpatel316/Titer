import { useState } from "react"; import { createRoot } from "react-dom/client"; import { CarbamazepineAutoinductionPkDialog } from "../../src/components/carbamazepine-autoinduction-pk-dialog";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><CarbamazepineAutoinductionPkDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
