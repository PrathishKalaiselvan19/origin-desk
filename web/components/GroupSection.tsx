"use client";

import { useState } from "react";

import { countStatuses, groupDescription, statLine } from "@/lib/format";
import type { Group } from "@/lib/types";

import Chevron from "./Chevron";
import FieldTable from "./FieldTable";

interface GroupSectionProps {
  group: Group;
  sectionId: string;
  /** The first group starts open so the page shows real rows on arrival. */
  defaultOpen?: boolean;
}

export default function GroupSection({
  group,
  sectionId,
  defaultOpen = false,
}: GroupSectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = `group-${sectionId}-${group.key.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  const description = groupDescription(group.rows);

  return (
    <div className="group">
      <button
        type="button"
        className="group-head"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((previous) => !previous)}
      >
        <Chevron />
        <span className="group-key">{group.key}</span>
        {description ? <span className="group-desc">{description}</span> : null}
        <span className="group-stats">{statLine(countStatuses(group.rows))}</span>
      </button>

      <div id={bodyId} hidden={!open}>
        <FieldTable rows={group.rows} sectionId={sectionId} groupKey={group.key} />
      </div>
    </div>
  );
}
