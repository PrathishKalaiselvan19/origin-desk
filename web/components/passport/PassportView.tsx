"use client";

import { useId, useState } from "react";

import QrCode from "@/components/QrCode";
import LangToggle from "@/components/desk/LangToggle";
import { chosenBy, useApprovals, useHsChoice } from "@/lib/approvals";
import { docTypeLabel, fileName } from "@/lib/format";
import { countryLabel, longDate, missingItems, useLang } from "@/lib/i18n";
import type { PassportModel } from "@/lib/passport";
import type { Source } from "@/lib/types";

const IMAGE_BASE = "/artifacts/";

function pct(value: number): string {
  return `${(value * 100).toFixed(2)}%`;
}

function where(source: Source, t: ReturnType<typeof useLang>["t"]): string {
  if (source.sheet && source.cell) return t.pp.cell(source.sheet, source.cell);
  if (typeof source.page === "number") return t.pp.page(source.page);
  return "";
}

/** The page scan with the cited region outlined, or the quoted cell for spreadsheets. */
function SourceDetail({ sources }: { sources: Source[] }) {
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

interface LineProps {
  label: React.ReactNode;
  value: React.ReactNode;
  sources: Source[];
  note?: string | null;
  noteTitle?: string;
  open: boolean;
  onToggle: () => void;
}

/** One passport line. The whole row is the button; the source opens below it. */
function Line({ label, value, sources, note, noteTitle, open, onToggle }: LineProps) {
  const panelId = useId();
  return (
    <li className="pp-line">
      <button type="button" className="pp-row" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
        <span className="pp-label">{label}</span>
        <span className="pp-value">{value}</span>
        <svg className="pp-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>
      <div id={panelId} className="pp-panel" hidden={!open}>
        {open ? (
          <>
            {note ? (
              <p className="pp-note">
                {noteTitle ? <span className="pp-note-title">{noteTitle}</span> : null}
                {note}
              </p>
            ) : null}
            <SourceDetail sources={sources} />
          </>
        ) : null}
      </div>
    </li>
  );
}

export default function PassportView({ model, slug }: { model: PassportModel; slug: string }) {
  const { t, lang } = useLang();
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (id: string) => () => setOpen((current) => (current === id ? null : id));

  // The approver's HS decision lives in the browser where it was made.
  const [hsChosen] = useHsChoice(
    model.part,
    model.hsOptions.map((option) => option.code),
  );
  const { entries } = useApprovals(model.part);
  const decidedBy = chosenBy(entries, hsChosen);

  let hsValue: React.ReactNode;
  let hsSources: Source[];
  let hsNote: string;
  if (model.hsConfirmed) {
    hsValue = <span className="pp-mono">{model.hsConfirmed.code}</span>;
    hsSources = model.hsConfirmed.sources;
    hsNote = t.pp.hsConfirmedReview;
  } else if (hsChosen) {
    hsValue = <span className="pp-mono">{hsChosen}</span>;
    hsSources = model.hsOptions.find((option) => option.code === hsChosen)?.sources ?? [];
    hsNote = decidedBy ? t.pp.hsConfirmedBy(decidedBy.name) : "";
  } else {
    hsValue = <span className="pp-pending">{t.pp.pending}</span>;
    hsSources = model.hsOptions.flatMap((option) => option.sources);
    hsNote = t.pp.hsPendingWhy(model.hsOptions.map((option) => option.code).join(", "));
  }

  const example = model.materials.find((m) => m.proven && m.sources[0]?.image);
  const exampleSource = example?.sources[0];

  return (
    <div className="pp">
      <header className="pp-head">
        <div className="pp-inner pp-head-inner">
          <div className="pp-topline">
            <span className="pp-kicker">{t.pp.label}</span>
            <LangToggle tone="dark" />
          </div>
          <div className="pp-titles">
            <h1 className="pp-title">{model.description ?? model.part}</h1>
            <span className="pp-part">{model.part}</span>
          </div>
          <span className="pp-status">
            <span className="pp-dot" aria-hidden="true" />
            {t.pp.status(model.confirmedFields, model.totalFields)}
          </span>
        </div>
      </header>

      <main className="pp-inner pp-body">
        <section className="pp-card" aria-labelledby="pp-product">
          <h2 className="pp-card-title" id="pp-product">
            {t.pp.product}
          </h2>
          <ul className="pp-lines">
            {model.maker ? (
              <Line
                label={t.pp.maker}
                value={
                  <>
                    <span className="pp-strong">{model.maker.name}</span>
                    {model.maker.place ? <span className="pp-sub">{model.maker.place}</span> : null}
                  </>
                }
                sources={model.maker.sources}
                open={open === "maker"}
                onToggle={toggle("maker")}
              />
            ) : null}
            <Line
              label={t.pp.hsCode}
              value={hsValue}
              sources={hsSources}
              note={hsNote}
              open={open === "hs"}
              onToggle={toggle("hs")}
            />
            {model.customerPartNo ? (
              <Line
                label={t.pp.customerPn}
                value={<span className="pp-mono">{model.customerPartNo.value}</span>}
                sources={model.customerPartNo.sources}
                open={open === "pn"}
                onToggle={toggle("pn")}
              />
            ) : null}
          </ul>
        </section>

        <section className="pp-card" aria-labelledby="pp-materials">
          <h2 className="pp-card-title" id="pp-materials">
            {t.pp.materials}
          </h2>
          <ul className="pp-lines">
            {model.materials.map((m) => (
              <Line
                key={m.key}
                label={
                  <>
                    <span className="pp-strong">{m.name}</span>
                    <span className="pp-key">{m.key}</span>
                  </>
                }
                value={
                  m.proven && m.country ? (
                    <span className="pp-country">{countryLabel(m.country, lang)}</span>
                  ) : (
                    <span className="pp-pending">{t.pp.beingVerified}</span>
                  )
                }
                sources={m.sources}
                note={m.proven ? null : (m.originNote ?? t.pp.missingProof(missingItems(m.missing, lang)))}
                noteTitle={t.pp.whyVerifying}
                open={open === m.key}
                onToggle={toggle(m.key)}
              />
            ))}
          </ul>
        </section>

        <section className="pp-card pp-card--pad" aria-labelledby="pp-where">
          <h2 className="pp-card-title pp-card-title--flush" id="pp-where">
            {t.pp.whereFrom}
          </h2>
          <p className="pp-hint">{t.pp.tapHint}</p>
          {example && exampleSource ? (
            <p className="pp-example">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M6 2h9l5 5v15H6z" />
                <path d="M14 2v6h6" />
              </svg>
              {t.pp.example(example.name, fileName(exampleSource.path), where(exampleSource, t))}
            </p>
          ) : null}
        </section>
      </main>

      <footer className="pp-inner pp-foot">
        <QrCode path={`/passport/${slug}`} label={t.qrLabel} size={72} />
        <span className="pp-foot-text">
          {t.pp.footer(longDate(model.generatedAt, lang))}
          <a className="pp-desk-link" href={`/${slug}`}>
            {t.pp.toDesk}
          </a>
        </span>
      </footer>
    </div>
  );
}
