"use client";

import { useEffect, useState } from "react";

import { groupAnchor } from "@/lib/desk";
import { anchorId, countStatuses, groupDescription, statLine } from "@/lib/format";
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
  const ownId = groupAnchor(sectionId, group.key);
  const description = groupDescription(group.rows);

  // A link to this group, or to any field inside it, opens the group first and
  // then scrolls: the browser cannot scroll to a target inside a hidden block.
  useEffect(() => {
    const rowIds = new Set(group.rows.map((row) => anchorId(sectionId, row.field_id, group.key)));
    const openIfTargeted = () => {
      const target = window.location.hash.slice(1);
      if (target !== ownId && !rowIds.has(target)) return;
      setOpen(true);
      requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView({ block: "start" }));
    };
    openIfTargeted();
    window.addEventListener("hashchange", openIfTargeted);
    return () => window.removeEventListener("hashchange", openIfTargeted);
  }, [group, sectionId, ownId]);

  return (
    <div className="group" id={ownId}>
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
