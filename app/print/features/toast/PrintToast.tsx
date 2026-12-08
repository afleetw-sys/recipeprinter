"use client";

/**
 * The print page's toast (the `Toasts` owner, docs/print-architecture.md):
 * the message, its tone and its one action. Moved out of the print page's JSX unchanged (A-3); calls no hooks.
 */
import { ICON_SIZE, XIcon } from "@/components/icons";
import { ToastAction, ToastTone } from "@/lib/useToast";

export interface PrintToastProps {
  toastMessage: string | null;
  toastTone: ToastTone;
  toastAction: ToastAction | null;
  clearToast: () => void;
  setToastMessage: (message: string | null) => void;
}

export function PrintToast({ toastMessage, toastTone, toastAction, clearToast, setToastMessage }: PrintToastProps) {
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
