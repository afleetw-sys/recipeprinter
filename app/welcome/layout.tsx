import type { Metadata } from "next";

// Per-person, so never indexed (see app/account/layout.tsx for why the layout).
export const metadata: Metadata = {
  title: "Welcome",
  robots: { index: false, follow: false },
};

export default function WelcomeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
