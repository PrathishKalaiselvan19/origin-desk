"use client";

import { useMemo, useState } from "react";

import { describeApproval, when } from "@/components/desk/ApprovalsLog";
import LangToggle from "@/components/desk/LangToggle";
import { SideNav, SideUser } from "@/components/desk/SideParts";
import { useAllApprovals } from "@/lib/approvals";
import { useLang } from "@/lib/i18n";
import type { DocStatus, Inventory } from "@/lib/inventory";
import { useSession } from "@/lib/session";

const PREVIEW_ROWS = 8;
const RECENT = 6;
const STATUSES: DocStatus[] = ["evidence", "in_scope", "duplicate", "out_scope", "misc"];

interface AdminViewProps {
  inventory: Inventory | null;
  parts: string[];
  /** Slug the Review / Passports links open. */
  slug: string;
}

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export default function AdminView({ inventory, parts, slug }: AdminViewProps) {
  const { t, lang } = useLang();
  const { canApprove } = useSession();
  const approvals = useAllApprovals(parts);

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<DocStatus | "all">("all");
  const [showAll, setShowAll] = useState(false);
  const [publish, setPublish] = useState(true);
  const [agents, setAgents] = useState(false);

  const files = inventory?.files ?? [];
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return files.filter(
      (file) =>
        (status === "all" || file.status === status) &&
        (!needle || `${file.folder}/${file.name}`.toLowerCase().includes(needle)),
    );
  }, [files, query, status]);
  const filtering = query.trim() !== "" || status !== "all";
  const visible = showAll || filtering ? filtered : filtered.slice(0, PREVIEW_ROWS);

  const exportLog = () => {
    const header = ["time", "part", "name", "role", "action", "code"];
    const lines = approvals.map((entry) =>
      [entry.at, entry.part, entry.name, entry.role, entry.action, entry.code].map(csvCell).join(","),
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n") + "\n"], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "origin-desk-approvals.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="desk">
      <aside className="side">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            OD.
          </span>
          <span className="brand-name">Origin Desk</span>
        </div>
        <SideNav current="admin" slug={slug} />
        <div className="side-push" />
        <SideUser />
      </aside>

      <main className="desk-main">
        <header className="desk-head">
          <h1 className="desk-title">{t.admin.title}</h1>
          <LangToggle />
        </header>

        <nav className="admin-tabs" aria-label={t.admin.sections}>
          <a href="#documents">{t.admin.documents}</a>
          <a href="#recent-approvals">{t.admin.approvals}</a>
          <a href="#sharing">{t.admin.sharing}</a>
        </nav>

        {inventory ? (
          <section className="admin-stats" aria-label={t.admin.documents}>
            <div className="card admin-stat">
              <span className="admin-stat-n">{inventory.summary.files}</span>
              <span className="admin-stat-label">{t.admin.statFiles}</span>
            </div>
            <div className="card admin-stat">
              <span className="admin-stat-n">{inventory.summary.ocr}</span>
              <span className="admin-stat-label">{t.admin.statOcr}</span>
            </div>
            <div className="card admin-stat">
              <span className="admin-stat-n">{inventory.summary.french}</span>
              <span className="admin-stat-label">{t.admin.statFrench}</span>
            </div>
            <div className="card admin-stat admin-stat--warn">
              <span className="admin-stat-n">{inventory.summary.duplicates}</span>
              <span className="admin-stat-label">{t.admin.statDuplicates(inventory.summary.duplicates)}</span>
            </div>
          </section>
        ) : null}

        <section className="card" id="documents" aria-labelledby="documents-title">
          <h2 className="sr-only" id="documents-title">
            {t.admin.documents}
          </h2>
          {inventory ? (
            <>
              <div className="admin-tools">
                <label className="admin-search">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <circle cx="11" cy="11" r="7" />
                    <path d="M20 20l-3.5-3.5" />
                  </svg>
                  <input
                    type="search"
                    aria-label={t.admin.search}
                    placeholder={t.admin.search}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </label>
                <select
                  className="admin-select"
                  aria-label={t.admin.colStatus}
                  value={status}
                  onChange={(event) => setStatus(event.target.value as DocStatus | "all")}
                >
                  <option value="all">{t.admin.allStatuses}</option>
                  {STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {t.admin.status[value]}
                    </option>
                  ))}
                </select>
                <span className="muted-sm">{t.admin.showing(visible.length, files.length)}</span>
              </div>

              <div className="scroll-x">
                <table className="itable admin-table">
                  <thead>
                    <tr>
                      <th scope="col">{t.admin.colFile}</th>
                      <th scope="col">{t.admin.colReadAs}</th>
                      <th scope="col">{t.admin.colLanguage}</th>
                      <th scope="col">{t.admin.colStatus}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((file) => (
                      <tr key={`${file.folder}/${file.name}`} className={file.status === "duplicate" ? "irow--gaps" : undefined}>
                        <th scope="row">
                          <span className="irow-name admin-file">{file.name}</span>
                          <span className="irow-key">{file.folder}</span>
                          {file.duplicate_of ? (
                            <span className="admin-dup">{t.admin.duplicateOf(file.duplicate_of)}</span>
                          ) : null}
                        </th>
                        <td>{t.admin.readAs[file.read_as] ?? file.read_as}</td>
                        <td>{file.lang ? file.lang.toUpperCase() : "—"}</td>
                        <td>
                          <span className={`doc-status doc-status--${file.status}`}>{t.admin.status[file.status]}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {visible.length === 0 ? <p className="todo-empty">{t.admin.noMatch}</p> : null}

              {!filtering && files.length > PREVIEW_ROWS ? (
                <button type="button" className="admin-more" onClick={() => setShowAll((value) => !value)}>
                  {showAll ? t.admin.showFewer : t.admin.showAll(files.length)}
                </button>
              ) : null}
            </>
          ) : (
            <p className="todo-empty">{t.admin.noInventory}</p>
          )}
        </section>

        <div className="admin-pair">
          <section className="card" id="recent-approvals" aria-labelledby="recent-title">
            <h2 className="card-title" id="recent-title">
              {t.admin.approvals}
            </h2>
            {approvals.length === 0 ? (
              <p className="todo-empty">{t.admin.approvalsEmpty}</p>
            ) : (
              <ul className="admin-log">
                {approvals.slice(0, RECENT).map((entry) => (
                  <li key={`${entry.part}-${entry.at}-${entry.action}`}>
                    <span>
                      <b>{describeApproval(entry, t)}</b> · {entry.part}
                    </span>
                    <span className="muted-sm">
                      {entry.name} · <time dateTime={entry.at}>{when(entry.at, lang)}</time>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {approvals.length > 0 ? (
              <button type="button" className="admin-more" onClick={exportLog}>
                {t.admin.exportLog}
              </button>
            ) : null}
          </section>

          <section className="card" id="sharing" aria-labelledby="sharing-title">
            <h2 className="card-title" id="sharing-title">
              {t.admin.sharing}
            </h2>
            <div className="admin-stored">
              <span className="muted-sm">{t.admin.storedIn}</span>
              <span className="pp-mono admin-stored-value">{t.admin.storedValue}</span>
            </div>
            <label className="admin-toggle">
              <span className="admin-toggle-text">
                <span className="todo-title">{t.admin.publish}</span>
                <span className="muted-sm">{t.admin.publishSub}</span>
              </span>
              <input
                type="checkbox"
                checked={publish}
                disabled={!canApprove}
                onChange={(event) => setPublish(event.target.checked)}
              />
            </label>
            <label className="admin-toggle">
              <span className="admin-toggle-text">
                <span className="todo-title">{t.admin.agents}</span>
                <span className="muted-sm">{t.admin.agentsSub}</span>
              </span>
              <input
                type="checkbox"
                checked={agents}
                disabled={!canApprove}
                onChange={(event) => setAgents(event.target.checked)}
              />
            </label>
            <p className="log-note">{canApprove ? t.admin.demoSwitches : t.admin.approverOnly}</p>
          </section>
        </div>
      </main>
    </div>
  );
}
