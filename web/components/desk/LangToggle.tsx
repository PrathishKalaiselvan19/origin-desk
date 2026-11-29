"use client";

import { useLang } from "@/lib/i18n";

/** EN / FR switch. `dark` is for violet headers (sign-in, passport). */
export default function LangToggle({ tone = "light" }: { tone?: "light" | "dark" }) {
  const { t, lang, setLang } = useLang();
  return (
    <div className={tone === "dark" ? "lang lang--dark" : "lang"} role="group" aria-label={t.languageLabel}>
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
