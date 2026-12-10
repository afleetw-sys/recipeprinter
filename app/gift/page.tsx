import type { Metadata } from "next";
import { STUDIO_LIVE } from "@/lib/studioProduct";
import { GiftPage } from "@/components/gift/GiftPage";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: STUDIO_LIVE ? "Gift a Cookbook or a Year of RecipePrinter" : "Give a cookbook or a year of Pro as a gift",
  description: STUDIO_LIVE
    ? "Give a cook two months to make as many cookbooks as they like, or a year of recipe cards in every theme. Paid once with nothing to renew, and they redeem it without any payment details."
    : "Give a year of RecipePrinter Pro or a cookbook they build from their own recipes. Print the gift card or send it, and they redeem it on their own account.",
  path: "/gift",
});

export default function Page() {
  return <GiftPage />;
}
