import type { Metadata } from "next";

// Per-person, so never indexed (see app/account/layout.tsx for why the layout).
export const metadata: Metadata = {
  title: "Partner",
  robots: { index: false, follow: false },
};

export default function PartnerLayout({ children }: { children: React.ReactNode }) {
  return children;
}
