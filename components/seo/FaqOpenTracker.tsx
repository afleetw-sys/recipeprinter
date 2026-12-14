"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { track } from "@/lib/analytics";

/**
 * Logs `faq_question_opened` each time someone opens a question in a
 * `FaqCards` list, with the question and the page it's on, so the most asked
 * questions can be counted in PostHog (Amelia, 2026-12-14). Closing one, or
 * the browser closing one because another opened, isn't logged.
 *
 * One listener around the list rather than a client component per question,
 * so the questions stay server-rendered. `toggle` doesn't bubble, so it is
 * caught on the way down instead.
 */
export function FaqOpenTracker({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const onToggle = (event: Event) => {
      const details = event.target;
      if (!(details instanceof HTMLDetailsElement) || !details.open) return;
      const question = details.dataset.question;
      if (question) track("faq_question_opened", { question, page: window.location.pathname });
    };
    root.addEventListener("toggle", onToggle, true);
    return () => root.removeEventListener("toggle", onToggle, true);
  }, []);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
