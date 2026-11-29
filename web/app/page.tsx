import ReviewScreen from "@/components/ReviewScreen";
import { getReview } from "@/lib/review";

export default function Page() {
  const review = getReview();

  return (
    <ReviewScreen
      review={{
        schema: review.schema,
        part: review.part,
        // Rendered into the page as text. Never read the clock during render.
        generated_at: review.generated_at,
        summary: review.summary,
        sections: review.sections,
      }}
    />
  );
}
