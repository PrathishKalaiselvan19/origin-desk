"use client";

import type { InputLine, Proof } from "@/lib/desk";
import { countryLabel, useLang } from "@/lib/i18n";

const CUSMA_PARTIES = new Set(["CA", "US", "MX"]);
const PROOF_GLYPH: Record<Proof, string> = { proven: "✓", gaps: "~", none: "!" };

export default function InputsTable({ part, inputs }: { part: string; inputs: InputLine[] }) {
  const { t, lang } = useLang();

  return (
    <section className="card" id="inputs" aria-labelledby="inputs-title">
      <h2 className="card-title" id="inputs-title">
        {t.inputsTitle(part, inputs.length)}
      </h2>
      <div className="scroll-x">
        <table className="itable">
          <thead>
            <tr>
              <th scope="col">{t.colInput}</th>
              <th scope="col">{t.colSupplier}</th>
              <th scope="col">{t.colMadeIn}</th>
              <th scope="col">{t.colEvidence}</th>
              <th scope="col">{t.colProof}</th>
            </tr>
          </thead>
          <tbody>
            {inputs.map((input) => (
              <tr key={input.key} className={`irow irow--${input.proof}`}>
                <th scope="row">
                  <a className="irow-link" href={`#${input.anchor}`}>
                    <span className="irow-name">{input.description}</span>
                    <span className="irow-key">{input.key}</span>
                  </a>
                </th>
                <td>{input.supplier ?? "—"}</td>
                <td>
                  {input.origin ? (
                    <>
                      {countryLabel(input.origin, lang)}
                      {!CUSMA_PARTIES.has(input.origin.toUpperCase()) ? (
                        <span className="outside-tag">{t.outsideCusma}</span>
                      ) : null}
                    </>
                  ) : (
                    <span className="unknown" title={input.originNote ?? undefined}>
                      {t.unknown}
                    </span>
                  )}
                </td>
                <td className="irow-evidence">{input.evidence ?? "—"}</td>
                <td>
                  <span className={`proof proof--${input.proof}`}>
                    <span aria-hidden="true">{PROOF_GLYPH[input.proof]}</span> {t.proof[input.proof]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
