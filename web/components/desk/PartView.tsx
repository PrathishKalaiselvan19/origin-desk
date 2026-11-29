import { buildDesk } from "@/lib/desk";
import { getDiscrepancies } from "@/lib/discrepancies";
import { buildPassport } from "@/lib/passport";
import { getDataRoom, getReview, listParts, partSlug } from "@/lib/review";

import SectionBlock from "../SectionBlock";
import DeskShell from "./DeskShell";
import Discrepancies from "./Discrepancies";
import SignInGate from "./SignIn";

/** Server entry for one part: reads the artifact, derives the desk, renders it. */
export default function PartView({ part }: { part: string }) {
  const review = getReview(part);
  const model = buildDesk(review);
  const parts = listParts().map((entry) => ({ part: entry, slug: partSlug(entry) }));
  const dataRoom = getDataRoom();

  return (
    <SignInGate>
      <DeskShell
        model={model}
        parts={parts}
        fileCount={dataRoom?.file_count ?? null}
        evidence={buildPassport(review)}
        belowTodo={<Discrepancies part={part} items={getDiscrepancies(part)} />}
      >
        {review.sections.map((section) => (
          <SectionBlock key={section.id} section={section} />
        ))}
      </DeskShell>
    </SignInGate>
  );
}

export const DEFAULT_PART = "AMB-220";

export function defaultPart(): string {
  const parts = listParts();
  return parts.includes(DEFAULT_PART) ? DEFAULT_PART : parts[0];
}

/** "Origin Desk — AMB-220 · Not ready", computed from the data, not the clock. */
export function titleFor(part: string): string {
  const model = buildDesk(getReview(part));
  const open = model.supplierTasks.length + model.fieldTasks.length + (model.hs ? 1 : 0);
  return `Origin Desk — ${part} · ${open > 0 ? "Not ready" : "Ready for sign-off"}`;
}
