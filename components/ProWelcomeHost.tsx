"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { announceProChanged, subscribeProWelcome, type ProWelcomeOptions } from "@/lib/proWelcome";

const ProWelcomeDialog = dynamic(() => import("@/components/ProWelcomeDialog").then((m) => m.ProWelcomeDialog), {
  ssr: false,
});

/**
 * Shows "You're on Pro" once a purchase announces it. Mounted in the root
 * layout on every route, so it loads nothing until then.
 */
export function ProWelcomeHost() {
  const [open, setOpen] = useState<ProWelcomeOptions | null>(null);
  useEffect(() => subscribeProWelcome((options) => setOpen(options)), []);
  if (!open) return null;
  return (
    <ProWelcomeDialog
      gift={open.gift}
      plan={open.plan ?? "pro"}
      onClose={() => {
        setOpen(null);
        announceProChanged();
      }}
    />
  );
}
