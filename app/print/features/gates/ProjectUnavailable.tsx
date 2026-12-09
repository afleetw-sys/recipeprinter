import Link from "next/link";
import type { Dispatch, SetStateAction } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { BookIcon } from "@/components/icons";
import { CookPilotLoginDialog } from "@/components/CookPilotAuth";
import type { User } from "firebase/auth";

/**
 * A bookmarked project link that cannot be opened (A-3, out of the print page):
 * signed out, not on this account, or a failed read. The page shows this in
 * place of the workspace, before its loading gate, because `items` stays null
 * in every one of these cases.
 */
export interface ProjectUnavailableProps {
  projectAccess: "needs-auth" | "missing" | "failed";
  showCookPilotLogin: boolean;
  setShowCookPilotLogin: Dispatch<SetStateAction<boolean>>;
  cookPilotLoginReason: "default" | "purchase" | "save";
  setCookPilotLoginReason: Dispatch<SetStateAction<"default" | "purchase" | "save">>;
  cookPilotUser: User | null;
  cancelSaveAfterLogin: () => void;
  signInIntro: () => { title: string; body: string } | undefined;
}

export function ProjectUnavailable({
  projectAccess,
  showCookPilotLogin,
  setShowCookPilotLogin,
  cookPilotLoginReason,
  setCookPilotLoginReason,
  cookPilotUser,
  cancelSaveAfterLogin,
  signInIntro,
}: ProjectUnavailableProps) {
  const copy = {
    "needs-auth": {
      title: "Sign in to see your project",
      body: "Your projects are saved to your account. Sign in and this one will be right here.",
      action: "Sign in",
    },
    missing: {
      title: "We couldn't find that project",
      body: "It might be saved to a different account. Signing in with that one will bring it back.",
      action: "Try another account",
    },
    failed: {
      title: "That project didn't load",
      body: "Something went wrong on the way to your account. Your project is safe, so it's worth another try.",
      action: "Try again",
    },
  }[projectAccess];
  return (
    <div className="h-full flex flex-col">
      <SiteHeader sticky chrome />
      <div className="flex-1 flex flex-col items-center justify-center gap-cp-4 text-center px-cp-6">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--cp-accent-warm)]">
          <BookIcon size={28} className="text-[var(--cp-on-accent-warm)]" />
        </div>
        <p className="font-bold text-cp-h2">{copy.title}</p>
        <p className="text-ink-soft max-w-sm leading-relaxed">{copy.body}</p>
        <div className="flex flex-wrap items-center justify-center gap-cp-3">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (projectAccess === "failed") {
                window.location.reload();
                return;
              }
              setCookPilotLoginReason("default");
              setShowCookPilotLogin(true);
            }}
          >
            {copy.action}
          </button>
          <Link href="/" className="btn btn-secondary">
            Back to your recipes
          </Link>
        </div>
      </div>
      {showCookPilotLogin && !cookPilotUser && (
        <CookPilotLoginDialog
          onClose={() => {
            setShowCookPilotLogin(false);
            cancelSaveAfterLogin();
          }}
          onAuthenticated={() => setShowCookPilotLogin(false)}
          reason={cookPilotLoginReason === "save" ? "default" : cookPilotLoginReason}
          intro={signInIntro()}
        />
      )}
    </div>
  );
}
