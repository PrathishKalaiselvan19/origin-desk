"use client";

import { useLang } from "@/lib/i18n";

export default function LangToggle() {
  const { t, lang, setLang } = useLang();
  return (
    <div className="lang" role="group" aria-label={t.languageLabel}>
      {(["en", "fr"] as const).map((code) => (
        <button
          key={code}
          type="button"
          aria-pressed={lang === code}
          className="lang-btn"
          onClick={() => setLang(code)}
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
