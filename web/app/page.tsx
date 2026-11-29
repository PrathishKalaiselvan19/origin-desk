import type { Metadata } from "next";

import PartView, { defaultPart, titleFor } from "@/components/desk/PartView";

export function generateMetadata(): Metadata {
  return { title: titleFor(defaultPart()) };
}

export default function Page() {
  return <PartView part={defaultPart()} />;
}
