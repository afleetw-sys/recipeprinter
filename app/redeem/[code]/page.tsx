import type { Metadata } from "next";
import { RedeemPage } from "@/components/gift/RedeemPage";

/** The gift card's QR code opens this, with the code filled in. Not indexed: one page per gift. */
export const metadata: Metadata = {
  title: "Redeem your gift",
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <RedeemPage initialCode={decodeURIComponent(code)} />;
}
