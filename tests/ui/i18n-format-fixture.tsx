import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { LocaleSelect } from "../../src/components/locale-select";
import { getLocale, onLocaleChange, t } from "../../src/lib/i18n";
import { formatLocalizedNumber } from "../../src/lib/i18n-format";

function Fixture() {
  const [loc, setLoc] = useState(getLocale());
  useEffect(() => onLocaleChange(setLoc), []);
  return (
    <main>
      <LocaleSelect />
      <p id="export-title">{t("dialog.exportTitle", undefined, loc)}</p>
      <p id="num">{formatLocalizedNumber(1234.5, { locale: loc, minimumFractionDigits: 1 })}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
