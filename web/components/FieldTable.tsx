import type { Row } from "@/lib/types";

import FieldRow from "./FieldRow";

interface FieldTableProps {
  rows: Row[];
  sectionId: string;
  groupKey?: string;
}

export default function FieldTable({ rows, sectionId, groupKey }: FieldTableProps) {
  return (
    <div className="tablewrap">
      <table className="grid">
        <colgroup>
          <col style={{ width: "24%" }} />
          <col />
          <col style={{ width: "122px" }} />
          <col style={{ width: "88px" }} />
          <col style={{ width: "112px" }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Field</th>
            <th scope="col">Value</th>
            <th scope="col">Status</th>
            <th scope="col" className="numeric">
              Evidence
            </th>
            <th scope="col">Provenance</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <FieldRow
              key={row.field_id}
              row={row}
              sectionId={sectionId}
              groupKey={groupKey}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
