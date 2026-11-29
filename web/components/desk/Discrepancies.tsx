"use client";

import type { Discrepancy, Severity } from "@/lib/discrepancies";
import { useLang } from "@/lib/i18n";

import "./Discrepancies.css";

/**
 * "Things that don't add up": cross-document findings from the backend pipeline,
 * shown on the part page below the to-do list. Findings that name this part
 * come first. The findings themselves are quoted from the pipeline (English).
 */

const COPY = {
  en: {
    title: (n: number) => `Things that don’t add up · ${n}`,
    intro: "Places where documents in the data room contradict each other, found by the backend pipeline.",
    severity: { high: "High", medium: "Medium", low: "Low" } as Record<Severity, string>,
    thisPart: (part: string) => `Names ${part}`,
    sources: "Sources",
  },
  fr: {
    title: (n: number) => `Ce qui ne concorde pas · ${n}`,
    intro: "Endroits où des documents de la salle de données se contredisent, relevés par le pipeline du serveur.",
    severity: { high: "Élevée", medium: "Moyenne", low: "Faible" } as Record<Severity, string>,
    thisPart: (part: string) => `Concerne ${part}`,
    sources: "Sources",
  },
};

/** `04_Engineering/BOMs/AMB_Series_Engineering_BOMs_2026.xlsx#AMB-230` -> `AMB_Series_Engineering_BOMs_2026.xlsx` */
function fileName(source: string): string {
  const withoutSheet = source.split("#")[0];
  return withoutSheet.slice(withoutSheet.lastIndexOf("/") + 1) || source;
}

export default function Discrepancies({ part, items }: { part: string; items: Discrepancy[] }) {
  const { lang } = useLang();
  const c = COPY[lang];
  if (items.length === 0) return null;

  return (
    <section className="card mismatch" id="discrepancies" aria-labelledby="mismatch-title">
      <h2 className="card-title" id="mismatch-title">
        {c.title(items.length)}
      </h2>
      <p className="mismatch-intro">{c.intro}</p>
      <ul className="mismatch-list">
        {items.map((item) => (
          <li key={item.id} className="mismatch-item">
            <div className="mismatch-head">
              <span className={`mismatch-sev mismatch-sev--${item.severity}`}>{c.severity[item.severity]}</span>
              <h3 className="mismatch-title">{item.title}</h3>
              {item.mentionsPart ? <span className="mismatch-part">{c.thisPart(part)}</span> : null}
            </div>
            <p className="mismatch-finding">{item.finding}</p>
            {item.sources.length > 0 ? (
              <p className="mismatch-sources">
                <span className="mismatch-sources-label">{c.sources}</span>
                {item.sources.map((source) => (
                  <span key={source} className="mismatch-file" title={source}>
                    {fileName(source)}
                  </span>
                ))}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
