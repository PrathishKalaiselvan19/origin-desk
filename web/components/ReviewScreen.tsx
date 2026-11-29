import {
  anchorId,
  displayValue,
  formatGeneratedAt,
  locateRows,
  STATUS_LABEL,
  STATUS_ORDER,
} from "@/lib/format";
import type { Review, Status } from "@/lib/types";

import SectionBlock from "./SectionBlock";
import StatusChip from "./StatusChip";

interface StatSpec {
  key: Status | "total";
  label: string;
  hint: string;
  value: number;
}

export default function ReviewScreen({ review }: { review: Review }) {
  const { summary, schema, part } = review;
  const located = locateRows(review.sections);
  const total = summary.total || located.length;

  const stats: StatSpec[] = [
    { key: "confirmed", label: "Confirmed", hint: "sources agree", value: summary.confirmed },
    {
      key: "conflicting",
      label: "Conflicting",
      hint: "sources disagree",
      value: summary.conflicting,
    },
    { key: "inferred", label: "Inferred", hint: "no working paper", value: summary.inferred },
    { key: "missing", label: "Missing", hint: "nothing in scope", value: summary.missing },
    {
      key: "total",
      label: "Fields",
      hint: `${review.sections.length} sections`,
      value: total,
    },
  ];

  const needsAction = summary.conflicting + summary.inferred + summary.missing;
  const attention = located.filter(
    (entry) => entry.row.status === "conflicting" || entry.row.status === "inferred",
  );

  const share = (count: number) => (total > 0 ? (count / total) * 100 : 0);

  return (
    <>
      <header className="appbar">
        <div className="shell appbar-inner">
          <div className="appbar-id">
            <span className="eyebrow">Trade compliance review</span>
            <div className="appbar-title">
              <h1 className="part">{part}</h1>
              <span className="schema-title">{schema.title}</span>
              <span className="version">schema {schema.version}</span>
            </div>
          </div>
          <div className="appbar-meta">
            <span className="stamp">
              Generated <b>{formatGeneratedAt(review.generated_at)}</b>
            </span>
            <span className="state-tag">Read only</span>
          </div>
        </div>
      </header>

      <main className="shell">
        <section className="summary" aria-label="Field status summary">
          <div className="summary-grid">
            {stats.map((stat) => (
              <div key={stat.key} className={`stat stat--${stat.key}`}>
                <span className="stat-label">{stat.label}</span>
                <span className="stat-value">{stat.value}</span>
                <span className="stat-hint">{stat.hint}</span>
              </div>
            ))}
          </div>
          <div className="meter-row">
            <div
              className="meter"
              role="img"
              aria-label={STATUS_ORDER.map(
                (status) =>
                  `${summary[status]} ${STATUS_LABEL[status].toLowerCase()}`,
              ).join(", ")}
            >
              {STATUS_ORDER.map((status) => (
                <span
                  key={status}
                  className={`meter-seg meter-seg--${status}`}
                  style={{ width: `${share(summary[status])}%` }}
                />
              ))}
            </div>
            <span className="meter-cap">
              {needsAction} of {total} fields need attention
            </span>
          </div>
        </section>

        {attention.length > 0 ? (
          <section className="attention" aria-label="Fields needing a decision">
            <span className="attention-title">Needs a decision</span>
            <ul className="attention-list">
              {attention.map(({ row, sectionId, groupKey }) => (
                <li
                  key={`${sectionId}-${groupKey ?? ""}-${row.field_id}`}
                  className="attention-item"
                >
                  <StatusChip status={row.status} />
                  <a
                    className="attention-link"
                    href={`#${anchorId(sectionId, row.field_id, groupKey)}`}
                  >
                    <span>{row.label}</span>
                    <span className="attention-value">{displayValue(row).text}</span>
                  </a>
                  <p className="attention-hint">{row.note}</p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <nav className="nav" aria-label="Sections">
          {review.sections.map((section) => {
            const fieldCount = section.repeat_group
              ? (section.groups ?? []).reduce((sum, group) => sum + group.rows.length, 0)
              : (section.rows ?? []).length;
            return (
              <a key={section.id} href={`#s-${section.id}`}>
                {section.title}
                <span className="nav-count">{fieldCount}</span>
              </a>
            );
          })}
        </nav>

        <p className="scroll-hint">Tables scroll sideways on narrow screens to reach status and sources.</p>

        {review.sections.map((section) => (
          <SectionBlock key={section.id} section={section} />
        ))}
      </main>
    </>
  );
}
