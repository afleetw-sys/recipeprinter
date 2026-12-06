"use client";

import { InviteLanding } from "@/components/InviteLanding";

/** Where a gift invite lands (/welcome/{code}): see components/InviteLanding.tsx. */
export default function WelcomePage() {
  return <InviteLanding initialKind="gift" />;
}
