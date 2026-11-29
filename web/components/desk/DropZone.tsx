"use client";

import { useId, useRef, useState } from "react";

import { shortDate, useLang } from "@/lib/i18n";

interface Queued {
  name: string;
  size: number;
}

function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Accepts files and lists them as queued. Nothing leaves the browser: the site is
 * static, and company documents must never go to a third party. The local
 * pipeline is what reads them.
 */
export default function DropZone({ fileCount, generatedAt }: { fileCount: number | null; generatedAt: string }) {
  const { t, lang } = useLang();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [queue, setQueue] = useState<Queued[]>([]);

  const add = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const incoming = Array.from(files, (file) => ({ name: file.name, size: file.size }));
    setQueue((previous) => {
      const seen = new Set(previous.map((item) => item.name));
      return [...previous, ...incoming.filter((item) => !seen.has(item.name))];
    });
  };

  return (
    <section
      className={over ? "drop drop--over" : "drop"}
      aria-label={t.dropTitle}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        add(event.dataTransfer.files);
      }}
    >
      <div className="drop-main">
        <span className="drop-icon" aria-hidden="true">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 16V4M7 9l5-5 5 5" />
            <path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
          </svg>
        </span>
        <span className="drop-text">
          <span className="drop-title">
            <span className="only-wide">{over ? t.dropActive : t.dropTitle}</span>
            <span className="only-narrow">{t.mobile.addDocument}</span>
          </span>
          <span className="drop-body">{t.dropBody}</span>
        </span>
        <span className="drop-actions">
          <label className="btn btn--accent" htmlFor={inputId}>
            <span className="only-wide">{t.choose}</span>
            <span className="only-narrow">{t.mobile.uploadFile}</span>
          </label>
          <input
            ref={inputRef}
            id={inputId}
            className="sr-only"
            type="file"
            multiple
            onChange={(event) => {
              add(event.target.files);
              if (inputRef.current) inputRef.current.value = "";
            }}
          />
          {fileCount !== null ? (
            <span className="drop-status">{t.dropStatus(fileCount, shortDate(generatedAt, lang))}</span>
          ) : null}
        </span>
      </div>

      {queue.length > 0 ? (
        <div className="queue">
          <div className="queue-head">
            <span>{t.queueTitle(queue.length)}</span>
            <button type="button" className="link-btn" onClick={() => setQueue([])}>
              {t.clear}
            </button>
          </div>
          <ul className="queue-list">
            {queue.map((item) => (
              <li key={item.name} className="queue-item">
                <span className="queue-name">{item.name}</span>
                <span className="queue-meta">
                  {sizeLabel(item.size)} · {t.queued}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
