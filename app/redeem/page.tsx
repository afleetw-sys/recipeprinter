import type { Metadata } from "next";
import { STUDIO_LIVE } from "@/lib/studioProduct";
import { RedeemPage } from "@/components/gift/RedeemPage";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Redeem a gift card",
  description: STUDIO_LIVE
    ? "Enter the code from your RecipePrinter gift card to start making cookbooks or recipe cards. There's nothing to pay and nothing renews."
    : "Enter the code from your RecipePrinter gift card to add a cookbook or a year of Pro to your account.",
  path: "/redeem",
});

export default function Page() {
  return <RedeemPage />;
}
