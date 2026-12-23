"use client";

/**
 * The print page's toast (the `Toasts` owner, docs/print-architecture.md):
 * the message, its tone and its one action. Moved out of the print page's JSX unchanged (A-3); reads the stores it needs (app/print/state/stores.tsx) and runs no effects.
 */
import { CheckCircleIcon, ICON_SIZE, XIcon } from "@/components/icons";
import type { LinkedUpdates } from "@/app/print/state/linkedRecipes";
import { useToastStore } from "@/app/print/state/stores";

export function PrintToast({ linkedUpdates = null }: { linkedUpdates?: LinkedUpdates | null }) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { toastMessage, toastTone, toastAction, clearToast, setToastMessage } = useToastStore();
  return (
    <>
      {/* Recipes changed in the project these came from, or went to: take the
          changes, or not (Amelia, 2026-12-23). Waits for an answer, in the same
          corner, and gives way to anything that just happened. */}
      {linkedUpdates && !toastMessage && (
        <div className="recipe-toast recipe-toast--quiet no-print" role="status" aria-live="polite">
          <span>{linkedUpdates.message}</span>
          <button type="button" className="recipe-toast__action" onClick={linkedUpdates.apply}>
            Apply changes
          </button>
          <button type="button" aria-label="Don't apply" title="Don't apply" onClick={linkedUpdates.decline}>
            <XIcon size={ICON_SIZE.sm} />
          </button>
        </div>
      )}
      {toastMessage && (
        <div
          className={`recipe-toast no-print ${toastTone === "error" ? "recipe-toast--error" : ""}`}
          /* A failure interrupts; a confirmation does not. Screen readers get
             the same distinction the colour makes for everyone else. */
          role={toastTone === "error" ? "alert" : "status"}
          aria-live={toastTone === "error" ? "assertive" : "polite"}
        >
          {toastTone === "done" && (
            /* Green: done (docs/color-roles.md). */
            <span className="recipe-toast__icon" aria-hidden="true">
              <CheckCircleIcon size={ICON_SIZE.md} />
            </span>
          )}
          <span>{toastMessage}</span>
          {toastAction && (
            <button
              type="button"
              className="recipe-toast__action"
              onClick={() => {
                // An action is for its own toast only (lib/useToast), so the
                // toast goes with it.
                toastAction.run();
                clearToast();
              }}
            >
              {toastAction.label}
            </button>
          )}
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => {
              setToastMessage(null);
            }}
          >
            <XIcon size={ICON_SIZE.sm} />
          </button>
        </div>
      )}
    </>
  );
}
