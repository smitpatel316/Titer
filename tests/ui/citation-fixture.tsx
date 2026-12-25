import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CiteDialog } from "../../src/components/cite-dialog";
import "../../src/styles.css";

function App() {
  const [open, setOpen] = useState(true);
  return (
    <main className="p-6">
      <button type="button" onClick={() => setOpen(true)}>
        Open Cite
      </button>
      <CiteDialog open={open} onClose={() => setOpen(false)} />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
