import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContributorFlow } from "@/app/c/ContributorFlow";
import { collectRecipesLive } from "@/lib/collectRecipesLive";
import { fetchCollectionLink } from "@/lib/collections.server";
import { SITE_NAME } from "@/lib/seo";

type PageProps = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { token } = await params;
  const base: Metadata = { robots: { index: false, follow: false } };
  if (!collectRecipesLive()) return base;
  const link = await fetchCollectionLink(token).catch(() => null);
  if (!link) return { ...base, title: "Recipe collection" };
  const who = link.ownerName ? `${link.ownerName} is collecting recipes` : "Recipes are being collected";
  const description = link.message || `${who} for ${link.title}. Add yours, no account needed.`;
  // Not `alternates.canonical`: the token is the link's whole secret, and a
  // canonical tag would only repeat it.
  return {
    ...base,
    title: `${link.title}: add your recipe`,
    description,
    openGraph: { title: link.title, description: `${who}. Add yours.`, siteName: SITE_NAME },
    twitter: { card: "summary_large_image", title: link.title, description: `${who}. Add yours.` },
  };
}

function Unavailable({ title, body }: { title: string; body: string }) {
  return (
    <div className="min-h-dvh bg-page text-ink grid place-items-center px-cp-6">
      <div className="max-w-sm text-center">
        <h1 className="text-cp-h2 font-bold">{title}</h1>
        <p className="mt-cp-3 text-ink-soft">{body}</p>
        <Link href="/" className="btn btn-primary mt-cp-5">
          Go to RecipePrinter
        </Link>
      </div>
    </div>
  );
}

export default async function CollectionPage({ params }: PageProps) {
  const { token } = await params;
  if (!collectRecipesLive()) notFound();
  let link: Awaited<ReturnType<typeof fetchCollectionLink>>;
  try {
    link = await fetchCollectionLink(token);
  } catch {
    return <Unavailable title="We couldn't open this link" body="Something went wrong on our end. Try again in a moment." />;
  }
  if (!link) {
    return (
      <Unavailable
        title="This link isn't collecting recipes"
        body="It may have been replaced with a new one. Ask whoever sent it for the latest link."
      />
    );
  }
  return <ContributorFlow token={token} link={link} />;
}
