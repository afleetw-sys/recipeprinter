import type { Metadata } from "next";
import { RedeemPage } from "@/components/gift/RedeemPage";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Redeem a gift card",
  description: "Enter the code from your RecipePrinter gift card to add a year of Pro or a cookbook to your account.",
  path: "/redeem",
});

export default function Page() {
  return <RedeemPage />;
}
