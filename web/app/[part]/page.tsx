import type { Metadata } from "next";
import { notFound } from "next/navigation";

import PartView, { titleFor } from "@/components/desk/PartView";
import { listParts, partFromSlug, partSlug } from "@/lib/review";

/** One prerendered page per review artifact: /amb-220, /amb-240, … */
export function generateStaticParams() {
  return listParts().map((part) => ({ part: partSlug(part) }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ part: string }> }): Promise<Metadata> {
  const part = partFromSlug((await params).part);
  return part ? { title: titleFor(part) } : {};
}

export default async function Page({ params }: { params: Promise<{ part: string }> }) {
  const part = partFromSlug((await params).part);
  if (!part) notFound();
  return <PartView part={part} />;
}
