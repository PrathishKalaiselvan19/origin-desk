import { cellValue, docTypeLabel, fileName, sourceCountLabel } from "@/lib/format";
import type { Row, Source } from "@/lib/types";

const IMAGE_BASE = "/artifacts/";

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

/** Page scan with an absolutely positioned highlight over the cited region. */
function EvidenceFigure({ source }: { source: Source }) {
  const label = `Page ${source.page ?? 1} of ${fileName(source.path)}`;

  const box =
    source.bbox && source.bbox.length === 4 && source.bbox.every((n) => Number.isFinite(n))
      ? source.bbox
      : null;

  const regionCaption = box
    ? `Highlight x ${percent(box[0])}–${percent(box[2])}, y ${percent(box[1])}–${percent(box[3])}`
    : "No page region recorded for this source";

  return (
    <figure className="shot">
      <div className="shot-frame">
        {/* Plain <img>: the highlight is positioned against the rendered box, so
            the page must keep its own aspect ratio rather than be cropped. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${IMAGE_BASE}${source.image}`} alt={label} loading="lazy" decoding="async" />
        {box ? (
          <span
            className="shot-box"
            aria-hidden="true"
            style={{
              left: percent(box[0]),
              top: percent(box[1]),
              width: percent(box[2] - box[0]),
              height: percent(box[3] - box[1]),
            }}
          />
        ) : null}
      </div>
      <figcaption className="shot-cap">
        <span>
          Page {source.page ?? 1} · {regionCaption}
        </span>
        <a href={`${IMAGE_BASE}${source.image}`} target="_blank" rel="noreferrer">
          Open full page
        </a>
      </figcaption>
    </figure>
  );
}

/** Spreadsheet source: the cell reference stands in for the page scan. */
function SheetCell({ source }: { source: Source }) {
  return (
    <div>
      <span className="micro">Spreadsheet cell</span>
      <table className="sheet">
        <tbody>
          <tr>
            <th scope="row">Sheet</th>
            <td>{source.sheet}</td>
          </tr>
          <tr>
            <th scope="row">Cell</th>
            <td className="cellref">{source.cell}</td>
          </tr>
          <tr>
            <th scope="row">Value</th>
            <td>{cellValue(source.snippet)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function SourceCard({ source, index }: { source: Source; index: number }) {
  const hasFigure = Boolean(source.image);
  const hasSheet = Boolean(source.sheet && source.cell);

  return (
    <li className="source">
      <div className="source-head">
        <span className="badge">{docTypeLabel(source.doc_type)}</span>
        <span className="source-name">{fileName(source.path)}</span>
        {typeof source.page === "number" ? <span className="source-meta">p. {source.page}</span> : null}
        {source.method ? <span className="source-meta">{source.method}</span> : null}
        <span className="source-meta">source {index + 1}</span>
      </div>

      <span className="source-path">{source.path}</span>

      <div
        className={
          hasFigure
            ? "source-body source-body--with-figure"
            : hasSheet
              ? "source-body source-body--with-cell"
              : "source-body"
        }
      >
        <div>
          <span className="micro">Extracted text</span>
          <blockquote className="snippet">{source.snippet}</blockquote>
          {source.extracted_by ? (
            <div className="source-foot">extracted by {source.extracted_by}</div>
          ) : null}
        </div>

        {hasFigure ? (
          <EvidenceFigure source={source} />
        ) : hasSheet ? (
          <SheetCell source={source} />
        ) : (
          <div>
            <span className="micro">Location</span>
            <span className="panel-meta">
              Page {typeof source.page === "number" ? source.page : "not recorded"}
            </span>
          </div>
        )}
      </div>
    </li>
  );
}

export default function Provenance({ row }: { row: Row }) {
  return (
    <div className="panel">
      <div className="panel-head">
        <span className="panel-title">Provenance</span>
        <span className="panel-meta">
          {sourceCountLabel(row.sources.length)}
          {row.evidence_types.length > 0
            ? ` · ${row.evidence_types.map(docTypeLabel).join(", ")}`
            : ""}
        </span>
      </div>

      {row.note ? (
        <p className="panel-note">
          <span className="micro">Reviewer note</span>
          {row.note}
        </p>
      ) : null}

      {row.sources.length === 0 ? (
        <p className="empty-state">
          No source document was recorded for this field. Nothing to cite, so nothing is
          asserted.
        </p>
      ) : (
        <ol className="sources">
          {row.sources.map((source, index) => (
            <SourceCard
              key={`${source.path}-${source.cell ?? source.page ?? index}`}
              source={source}
              index={index}
            />
          ))}
        </ol>
      )}
    </div>
  );
}
