import type { Metadata } from "next";

import AdminView from "@/components/admin/AdminView";
import { defaultPart } from "@/components/desk/PartView";
import SignInGate from "@/components/desk/SignIn";
import { getInventory } from "@/lib/inventory";
import { listParts, partSlug } from "@/lib/review";

export const metadata: Metadata = { title: "Origin Desk — Admin" };

/** Admin: the document room, recent decisions, and sharing switches. Sign-in required. */
export default function Page() {
  return (
    <SignInGate>
      <AdminView inventory={getInventory()} parts={listParts()} slug={partSlug(defaultPart())} />
    </SignInGate>
  );
}
