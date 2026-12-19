"use client";

import { useEffect, useState } from "react";
import { useCookPilotAuth } from "@/components/CookPilotAuth";
import { ReasonQuestionDialog } from "@/components/ReasonQuestionDialog";
import { track, type ProCancelReason } from "@/lib/analytics";
import { markProCancelAsked, proCancelAskedOnDevice, rememberProCancelAskedOnDevice } from "@/lib/proCancelAsked";
import { cancelledPlanToAsk, type CancelledPlan } from "@/lib/proCancelReason";
import { PRO_CHANGED_EVENT } from "@/lib/proWelcome";
import { loadRecipePrinterUserProfile } from "@/lib/recipePrinterUserProfile";
import { sessionStore } from "@/lib/storage";

/** The one-tap answers, in display order; "Other" with a box comes last. */
const CANCEL_REASONS: { reason: Exclude<ProCancelReason, "other">; label: string }[] = [
  { reason: "printed_what_i_needed", label: "I printed what I needed" },
  { reason: "not_used_enough", label: "I don't use it often enough" },
  { reason: "too_expensive", label: "Too expensive" },
  { reason: "something_didnt_work", label: "Something didn't work" },
];

/**
 * Reads the account once per tab session, and again whenever the plan may have
 * changed (a return from the billing portal announces `PRO_CHANGED_EVENT`, a
 * few times while RevenueCat catches up). So the question comes up right after
 * someone cancels in the portal, or the next time a cancelled member comes back.
 * Shown at most once per person: it is marked asked as it opens.
 */
export function ProCancelReasonCheck() {
  const { user } = useCookPilotAuth();
  const uid = user && !user.isAnonymous ? user.uid : null;
  const [plan, setPlan] = useState<CancelledPlan | null>(null);

  useEffect(() => {
    if (!uid) return;
    const signedInUid = uid;
    const sessionKey = `rp:pro-cancel-checked:${signedInUid}`;
    let alive = true;
    let reading = false;
    let settled = false;

    async function check() {
      if (!alive || reading || settled) return;
      if (proCancelAskedOnDevice()) {
        settled = true;
        return;
      }
      reading = true;
      try {
        const profile = await loadRecipePrinterUserProfile(signedInUid);
        if (!alive) return;
        sessionStore.set(sessionKey, "1");
        if (profile.cancelQuestionAskedAt !== null) {
          rememberProCancelAskedOnDevice();
          settled = true;
          return;
        }
        const cancelled = cancelledPlanToAsk(profile.mirroredEntitlements);
        if (!cancelled || proCancelAskedOnDevice()) return;
        settled = true;
        void markProCancelAsked(signedInUid);
        track("pro_cancel_reason_asked", { plan: cancelled });
        setPlan(cancelled);
      } catch {
        // The account couldn't be read: ask another time.
      } finally {
        reading = false;
      }
    }

    if (sessionStore.get(sessionKey) === null) void check();
    const onChange = () => void check();
    window.addEventListener(PRO_CHANGED_EVENT, onChange);
    return () => {
      alive = false;
      window.removeEventListener(PRO_CHANGED_EVENT, onChange);
    };
  }, [uid]);

  if (!plan) return null;
  return (
    <ReasonQuestionDialog
      title={`Why did you cancel ${plan === "studio" ? "Studio" : "Pro"}?`}
      reasons={CANCEL_REASONS}
      onAnswer={(reason, detail) => {
        track("pro_cancel_reason_answered", detail ? { plan, reason, detail } : { plan, reason });
        setPlan(null);
      }}
      onClose={() => setPlan(null)}
    />
  );
}
