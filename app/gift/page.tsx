import type { Metadata } from "next";
import { GiftPage } from "@/components/gift/GiftPage";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Gift a Cookbook or a Year of Pro",
  description: "Give someone who loves to cook a way to design their own cookbooks or a year of Pro for beautiful recipe cards. Paid once with nothing to renew, and they redeem it without any payment details.",
  path: "/gift",
});

export default function Page() {
  return <GiftPage />;
}
