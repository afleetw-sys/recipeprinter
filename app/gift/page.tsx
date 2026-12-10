import type { Metadata } from "next";
import { STUDIO_LIVE } from "@/lib/studioProduct";
import { GiftPage } from "@/components/gift/GiftPage";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: STUDIO_LIVE ? "Give a cookbook or a year of RecipePrinter as a gift" : "Give a cookbook or a year of Pro as a gift",
  description: STUDIO_LIVE
    ? "Give two months to make as many cookbooks as they like, or a year of RecipePrinter. Print the gift card or send it, and they redeem it on their own account."
    : "Give a year of RecipePrinter Pro or a cookbook they build from their own recipes. Print the gift card or send it, and they redeem it on their own account.",
  path: "/gift",
});

export default function Page() {
  return <GiftPage />;
}
