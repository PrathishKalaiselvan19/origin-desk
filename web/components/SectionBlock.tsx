import { countStatuses, sectionRows, statLine } from "@/lib/format";
import type { Section } from "@/lib/types";

import FieldTable from "./FieldTable";
import GroupSection from "./GroupSection";

export default function SectionBlock({ section }: { section: Section }) {
  const rows = sectionRows(section);
  const counts = countStatuses(rows);
  const groups = section.groups ?? [];

  return (
    <section className="section" id={`s-${section.id}`} aria-labelledby={`h-${section.id}`}>
      <div className="section-head">
        <div>
          <h2 className="section-title" id={`h-${section.id}`}>
            {section.title}
          </h2>
          <p className="section-desc">{section.description}</p>
        </div>
        <span className="section-counts">
          {statLine(counts)}
          {section.repeat_group ? ` · ${groups.length} inputs` : ""}
        </span>
      </div>

      {section.repeat_group ? (
        <div className="groups">
          {groups.map((group, index) => (
            <GroupSection
              key={group.key}
              group={group}
              sectionId={section.id}
              defaultOpen={index === 0}
            />
          ))}
        </div>
      ) : (
        <FieldTable rows={rows} sectionId={section.id} />
      )}
    </section>
  );
}
