"use client";

/**
 * The print page's toast (the `Toasts` owner, docs/print-architecture.md):
 * the message, its tone and its one action. Moved out of the print page's JSX unchanged (A-3); reads the stores it needs (app/print/state/stores.tsx) and runs no effects.
 */
import { CheckCircleIcon, ICON_SIZE, XIcon } from "@/components/icons";
import { useToastStore } from "@/app/print/state/stores";

export function PrintToast() {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { toastMessage, toastTone, toastAction, clearToast, setToastMessage } = useToastStore();
  return (
    <>
      {toastMessage && (
        <div
          className={`recipe-toast no-print ${toastTone === "error" ? "recipe-toast--error" : ""}`}
          /* A failure interrupts; a confirmation does not. Screen readers get
             the same distinction the colour makes for everyone else. */
          role={toastTone === "error" ? "alert" : "status"}
          aria-live={toastTone === "error" ? "assertive" : "polite"}
        >
          {toastTone === "done" && (
            /* Clay, not a colour of its own: it informs (docs/color-roles.md). */
            <span className="recipe-toast__icon glyph-warm" aria-hidden="true">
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
