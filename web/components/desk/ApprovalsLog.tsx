"use client";

import type { ApprovalEntry } from "@/lib/approvals";
import { type Lang, type Strings, useLang } from "@/lib/i18n";

/** One log line, e.g. "Set HS code to 7326.90". Shared with the Admin page. */
export function describeApproval(entry: ApprovalEntry, t: Strings): string {
  if (entry.action === "hs_set") return t.logHsSet(entry.code);
  if (entry.action === "hs_ruling") return t.logHsRuling(entry.code);
  return t.logHsCleared(entry.code);
}

export function when(iso: string, lang: Lang): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(lang === "fr" ? "fr-CA" : "en-CA", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ApprovalsLog({ entries }: { entries: ApprovalEntry[] }) {
  const { t, lang } = useLang();
  const newestFirst = [...entries].reverse();

  return (
    <section className="card" id="approvals" aria-labelledby="approvals-title">
      <h2 className="card-title" id="approvals-title">
        {t.approvalsTitle(entries.length)}
      </h2>

      {entries.length === 0 ? (
        <p className="todo-empty">{t.approvalsEmpty}</p>
      ) : (
        <div className="scroll-x">
          <table className="itable log">
            <thead>
              <tr>
                <th scope="col">{t.colWhen}</th>
                <th scope="col">{t.colWho}</th>
                <th scope="col">{t.colDecision}</th>
              </tr>
            </thead>
            <tbody>
              {newestFirst.map((entry) => (
                <tr key={`${entry.at}-${entry.action}-${entry.code}`}>
                  <td className="log-when">
                    <time dateTime={entry.at}>{when(entry.at, lang)}</time>
                  </td>
                  <th scope="row">
                    <span className="irow-name">{entry.name}</span>{" "}
                    <span className="log-role">{entry.role === "approver" ? t.roleApprover : t.roleViewer}</span>
                  </th>
                  <td>
                    {describeApproval(entry, t)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="log-note">{t.approvalsNote}</p>
    </section>
  );
}
