"use client";

import { docTypeLabel, fileName } from "@/lib/format";
import { type Strings, useLang } from "@/lib/i18n";
import type { Source } from "@/lib/types";

/**
 * One source, shown the same way everywhere outside the desk table: the page scan
 * with the cited region outlined (or the spreadsheet cell), the quoted text, and
 * the other sources folded underneath. Used by the passport and the mobile sheets.
 */

const IMAGE_BASE = "/artifacts/";

function pct(value: number): string {
  return `${(value * 100).toFixed(2)}%`;
}

export function where(source: Source, t: Strings): string {
  if (source.sheet && source.cell) return t.pp.cell(source.sheet, source.cell);
  if (typeof source.page === "number") return t.pp.page(source.page);
  return "";
}

export default function SourceDetail({ sources }: { sources: Source[] }) {
  const { t } = useLang();
  if (sources.length === 0) return <p className="pp-nosource">{t.pp.noSource}</p>;

  const [primary, ...rest] = sources;
  const box = primary.bbox && primary.bbox.length === 4 ? primary.bbox : null;

  return (
    <div className="pp-source">
      <div className="pp-source-head">
        <span className="pp-doctype">{docTypeLabel(primary.doc_type)}</span>
        <span className="pp-file">{fileName(primary.path)}</span>
        <span className="pp-where">{where(primary, t)}</span>
      </div>

      {primary.image ? (
        <figure className="pp-shot">
          <div className="pp-shot-frame">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`${IMAGE_BASE}${primary.image}`}
              alt={`${fileName(primary.path)} ${where(primary, t)}`}
              loading="lazy"
              decoding="async"
            />
            {box ? (
              <span
                className="pp-shot-box"
                aria-hidden="true"
                style={{
                  left: pct(box[0]),
                  top: pct(box[1]),
                  width: pct(box[2] - box[0]),
                  height: pct(box[3] - box[1]),
                }}
              />
            ) : null}
          </div>
          <figcaption>
            <a href={`${IMAGE_BASE}${primary.image}`} target="_blank" rel="noreferrer">
              {t.pp.openPage}
            </a>
          </figcaption>
        </figure>
      ) : null}

      <span className="pp-quoted">{t.pp.quoted}</span>
      <blockquote className="pp-quote">{primary.snippet}</blockquote>

      {rest.length > 0 ? (
        <details className="pp-more">
          <summary>{t.pp.moreSources(rest.length)}</summary>
          <ul>
            {rest.map((source, index) => (
              <li key={`${source.path}-${source.page ?? source.cell ?? index}`}>
                <span className="pp-doctype">{docTypeLabel(source.doc_type)}</span>{" "}
                {source.image ? (
                  <a href={`${IMAGE_BASE}${source.image}`} target="_blank" rel="noreferrer">
                    {fileName(source.path)}
                  </a>
                ) : (
                  fileName(source.path)
                )}{" "}
                <span className="pp-where">{where(source, t)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
