import type { Metadata } from "next";
import { notFound } from "next/navigation";

import PassportView from "@/components/passport/PassportView";
import { buildPassport } from "@/lib/passport";
import { getReview, listParts, partFromSlug, partSlug } from "@/lib/review";

import "./passport.css";

/**
 * Public product passport: /passport/amb-220, /passport/amb-240.
 * Deliberately outside SignInGate — anyone with the link (or the QR code) can read it.
 */
export function generateStaticParams() {
  return listParts().map((part) => ({ part: partSlug(part) }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ part: string }> }): Promise<Metadata> {
  const part = partFromSlug((await params).part);
  return part
    ? {
        title: `Product passport — ${part}`,
        description: `Digital product passport for ${part}: maker, HS code, and where each material comes from, with the source document behind every line.`,
      }
    : {};
}

export default async function Page({ params }: { params: Promise<{ part: string }> }) {
  const { part: slug } = await params;
  const part = partFromSlug(slug);
  if (!part) notFound();
  return <PassportView model={buildPassport(getReview(part))} slug={partSlug(part)} />;
}
