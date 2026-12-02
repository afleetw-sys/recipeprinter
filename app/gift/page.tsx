import type { Metadata } from "next";
import { GiftPage } from "@/components/gift/GiftPage";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Give a cookbook or a year of Pro as a gift",
  description:
    "Give a year of RecipePrinter Pro or a cookbook they build from their own recipes. Print the gift card or send it, and they redeem it on their own account.",
  path: "/gift",
});

export default function Page() {
  return <GiftPage />;
}
