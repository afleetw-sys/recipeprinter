"use client";

import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";
import { connectionBlocksGoogle, subscribeConnectionBlock } from "@/lib/googleReachability";

// Loaded only on a connection that needs it, so no page pays for it otherwise.
const ConnectionBlockedDialog = dynamic(
  () => import("@/components/ConnectionBlockedDialog").then((m) => m.ConnectionBlockedDialog),
  { ssr: false },
);

/**
 * Tells someone, once per page, that their connection blocks the services
 * RecipePrinter runs on (lib/googleReachability), so they stop retrying
 * imports and sign-in that can't work there.
 */
export function ConnectionBlockedNotice() {
  const blocked = useSyncExternalStore(subscribeConnectionBlock, connectionBlocksGoogle, () => false);
  const [closed, setClosed] = useState(false);
  if (!blocked || closed) return null;
  return <ConnectionBlockedDialog onClose={() => setClosed(true)} />;
}
