"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useLang } from "@/lib/i18n";

/**
 * Three tooltip bubbles that point at the verdict card, the to-do list and the
 * HS code section. Shown once per browser after sign-in; replayable from the
 * sidebar. No library: the bubble is positioned in document coordinates against
 * the target's bounding box.
 */

export const TIPS_SEEN_KEY = "origin-desk:tips-seen";

export type TipId = "verdict" | "todo" | "hs";

/** Where each tip points; the first one that is visible wins (phones hide #hs). */
const TARGETS: Record<TipId, string[]> = {
  verdict: ["verdict"],
  todo: ["todo"],
  hs: ["hs", "todo-hs"],
};

function findTarget(id: TipId): HTMLElement | null {
  for (const candidate of TARGETS[id]) {
    const element = document.getElementById(candidate);
    if (element && element.getClientRects().length > 0) return element;
  }
  return null;
}

interface Placement {
  top: number;
  left: number;
  width: number;
  arrowX: number;
  side: "above" | "below";
  spot: { top: number; left: number; width: number; height: number };
}

const GAP = 14; // bubble ↔ target
const EDGE = 16; // bubble ↔ viewport edge
const HEADROOM = 24; // space kept above the bubble when scrolling

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

export function tipsSeen(): boolean {
  try {
    return window.localStorage.getItem(TIPS_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function markSeen() {
  try {
    window.localStorage.setItem(TIPS_SEEN_KEY, "1");
  } catch {
    /* shown again next visit; harmless */
  }
}

interface OnboardingProps {
  part: string;
  /** Targets in order; ids missing from the page are skipped. */
  steps: TipId[];
  /** Index of the open step, or null when the tour is closed. */
  step: number | null;
  onStep: (step: number | null) => void;
}

export default function Onboarding({ part, steps, step, onStep }: OnboardingProps) {
  const { t } = useLang();
  const bubbleRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);

  const id = step !== null ? steps[step] : null;
  const last = step !== null && step === steps.length - 1;

  const close = useCallback(() => {
    markSeen();
    onStep(null);
  }, [onStep]);

  /** Measure the target and the bubble; return where the bubble goes (document coords). */
  const measure = useCallback((): Placement | null => {
    if (!id || !bubbleRef.current) return null;
    const target = findTarget(id);
    if (!target) return null;

    const rect = target.getBoundingClientRect();
    const docTop = rect.top + window.scrollY;
    const docLeft = rect.left + window.scrollX;
    const viewport = document.documentElement.clientWidth;
    const width = Math.min(360, viewport - EDGE * 2);
    const height = bubbleRef.current.offsetHeight;

    // Above the target when there is document room for it, otherwise below.
    const side: Placement["side"] = docTop - height - GAP >= EDGE ? "above" : "below";
    const top = side === "above" ? docTop - GAP - height : docTop + rect.height + GAP;
    const left = clamp(docLeft, window.scrollX + EDGE, window.scrollX + viewport - width - EDGE);
    // Point at the target's left part (titles live there), kept inside the bubble.
    const arrowX = clamp(docLeft + Math.min(rect.width / 2, 56) - left, 18, width - 18);

    return {
      top,
      left,
      width,
      arrowX,
      side,
      spot: { top: docTop - 6, left: docLeft - 6, width: rect.width + 12, height: rect.height + 12 },
    };
  }, [id]);

  // Place, then scroll so the bubble and the top of the target are in view.
  useLayoutEffect(() => {
    if (!id) {
      setPlacement(null);
      return;
    }
    const next = measure();
    setPlacement(next);
    if (!next) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const want = next.side === "above" ? next.top - HEADROOM : next.spot.top - HEADROOM;
    window.scrollTo({ top: Math.max(0, want), behavior: reduce ? "auto" : "smooth" });
  }, [id, measure]);

  // Move focus into the bubble once it is visible (a hidden element can't take focus).
  const placed = placement !== null;
  useEffect(() => {
    if (id && placed) primaryRef.current?.focus({ preventScroll: true });
  }, [id, placed]);

  // Keep it attached when the window resizes; Esc skips the tour.
  useEffect(() => {
    if (!id) return;
    const onResize = () => setPlacement(measure());
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
    };
  }, [id, measure, close]);

  if (step === null || !id) return null;

  const copy = t.tips[id];
  // Only ever rendered in the browser (the tour starts from an effect).
  const firstWidth = Math.min(360, document.documentElement.clientWidth - EDGE * 2);

  return createPortal(
    <>
      {placement ? (
        <div
          className="tip-spot"
          aria-hidden="true"
          style={{
            top: placement.spot.top,
            left: placement.spot.left,
            width: placement.spot.width,
            height: placement.spot.height,
          }}
        />
      ) : null}
      <div
        ref={bubbleRef}
        className={`tip tip--${placement?.side ?? "above"}`}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tip-title"
        aria-describedby="tip-body"
        style={
          placement
            ? { top: placement.top, left: placement.left, width: placement.width }
            : // First paint: off-screen so the height can be measured.
              { top: -9999, left: 0, width: firstWidth, visibility: "hidden" }
        }
      >
        <span className="tip-count">{t.tips.count(step + 1, steps.length)}</span>
        <h2 className="tip-title" id="tip-title">
          {copy.title}
        </h2>
        <p className="tip-body" id="tip-body">
          {copy.body(part)}
        </p>
        <div className="tip-actions">
          {!last ? (
            <button type="button" className="tip-skip" onClick={close}>
              {t.tips.skip}
            </button>
          ) : null}
          <button
            ref={primaryRef}
            type="button"
            className="tip-next"
            onClick={() => (last ? close() : onStep(step + 1))}
          >
            {last ? t.tips.done : t.tips.next}
          </button>
        </div>
        {placement ? <span className="tip-arrow" aria-hidden="true" style={{ left: placement.arrowX }} /> : null}
      </div>
    </>,
    document.body,
  );
}
