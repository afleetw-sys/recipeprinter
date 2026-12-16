import type { Metadata } from "next";
import { RedeemPage } from "@/components/gift/RedeemPage";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Redeem a gift card",
  description: "Enter the code from your RecipePrinter gift card to start making cookbooks or recipe cards. There's nothing to pay and nothing renews.",
  path: "/redeem",
});

export default function Page() {
  return <RedeemPage />;
}
