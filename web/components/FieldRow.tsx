"use client";

import { useEffect, useId, useState } from "react";

import {
  anchorId,
  countryName,
  displayValue,
  GENERIC_MISSING_NOTE,
} from "@/lib/format";
import type { Row } from "@/lib/types";

import Chevron from "./Chevron";
import Provenance from "./Provenance";
import StatusChip from "./StatusChip";

interface FieldRowProps {
  row: Row;
  sectionId: string;
  groupKey?: string;
}

export default function FieldRow({ row, sectionId, groupKey }: FieldRowProps) {
  const [open, setOpen] = useState(false);
  const generatedId = useId();
  const panelId = `panel-${generatedId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const rowId = anchorId(sectionId, row.field_id, groupKey);

  // Arriving from a to-do "Review" link opens this row's sources.
  useEffect(() => {
    const openIfTargeted = () => {
      if (window.location.hash === `#${rowId}`) setOpen(true);
    };
    openIfTargeted();
    window.addEventListener("hashchange", openIfTargeted);
    return () => window.removeEventListener("hashchange", openIfTargeted);
  }, [rowId]);

  const value = displayValue(row);
  const country = row.type === "country" ? countryName(row.value) : null;

  const isAlert = row.status === "conflicting" || row.status === "inferred";
  const note = row.note.trim();
  const showNote = note.length > 0 && (isAlert || note !== GENERIC_MISSING_NOTE);

  return (
    <>
      <tr
        className="row"
        id={rowId}
        data-status={row.status}
        data-open={open ? "true" : undefined}
      >
        <th scope="row" className="cell-field">
          <span className="field-label">{row.label}</span>
          <span className="field-id">
            {row.field_id}
            {row.status === "missing" && row.required ? (
              <span className="field-flag"> · required</span>
            ) : null}
          </span>
        </th>

        <td className="cell-value">
          {value.text ? (
            <span className="value" title={value.raw ?? undefined}>
              {value.text}
              {country ? <span className="value-country">{country}</span> : null}
            </span>
          ) : (
            <span className="value-empty">
              —<span className="sr-only">No value recorded</span>
            </span>
          )}

          {showNote ? (
            <p className={`note ${isAlert ? `note--${row.status}` : "note--quiet"}`}>
              {isAlert ? (
                <span className="note-label">
                  {row.status === "conflicting" ? "Conflict" : "Inference"}
                </span>
              ) : null}
              {note}
            </p>
          ) : null}

          {row.derived_check ? (
            <span className="derived">
              <span aria-hidden="true">✓</span> {row.derived_check}
            </span>
          ) : null}
        </td>

        <td className="cell-status">
          <StatusChip status={row.status} />
        </td>

        <td className="cell-evidence numeric">
          <span className={row.sources.length === 0 ? "count count--zero" : "count"}>
            {row.sources.length}
          </span>
        </td>

        <td className="cell-action">
          <button
            type="button"
            className="disclosure"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={`${open ? "Hide" : "Show"} provenance for ${row.label}`}
            onClick={() => setOpen((previous) => !previous)}
          >
            <Chevron />
            {open ? "Hide" : "Sources"}
          </button>
        </td>
      </tr>

      <tr className="panel-row" hidden={!open}>
        <td colSpan={5}>
          <div id={panelId}>{open ? <Provenance row={row} /> : null}</div>
        </td>
      </tr>
    </>
  );
}
