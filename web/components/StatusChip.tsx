import { STATUS_GLYPH, STATUS_LABEL, STATUS_MEANING } from "@/lib/format";
import type { Status } from "@/lib/types";

/**
 * Status is carried by the word, the border style and the glyph as well as the
 * colour, so it survives greyscale printing and every form of colour blindness.
 */
export default function StatusChip({ status }: { status: Status }) {
  return (
    <span className={`chip chip--${status}`} title={STATUS_MEANING[status]}>
      <span className="chip-glyph" aria-hidden="true">
        {STATUS_GLYPH[status]}
      </span>
      {STATUS_LABEL[status]}
    </span>
  );
}
