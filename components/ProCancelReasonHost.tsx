"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { onCookPilotSignedInChange, readCookPilotWasSignedIn } from "@/lib/cookPilotSession";
import { proCancelAskedOnDevice } from "@/lib/proCancelAsked";

const ProCancelReasonCheck = dynamic(
  () => import("@/components/ProCancelReasonCheck").then((m) => m.ProCancelReasonCheck),
  { ssr: false },
);

/**
 * "Why did you cancel?", mounted in the root layout on every route. It loads
 * nothing for a browser that has never signed in or has already asked: the
 * check itself (components/ProCancelReasonCheck.tsx) is fetched only for a
 * signed-in browser that might still be asked.
 */
export function ProCancelReasonHost() {
  const [mayAsk, setMayAsk] = useState(false);
  useEffect(() => {
    const decide = () => setMayAsk(readCookPilotWasSignedIn() && !proCancelAskedOnDevice());
    decide();
    return onCookPilotSignedInChange(decide);
  }, []);
  return mayAsk ? <ProCancelReasonCheck /> : null;
}
