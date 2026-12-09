import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { SharedRecipeCardRedirect } from "@/components/SharedRecipeCardRedirect";
import { fetchSharedRecipeCard } from "@/lib/sharedRecipeCards.server";
import { absoluteUrl, LOGO_PATH, SITE_NAME } from "@/lib/seo";

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const card = await fetchSharedRecipeCard(slug).catch(() => null);
  if (!card) return {};

  const title = card.recipe.title || "Recipe";
  const description = `Print this ${title} recipe card with ${SITE_NAME}.`;
  const path = `/print/${slug}`;
  const ogTitle = `${title} · ${SITE_NAME}`;
  const image = card.recipe.image && /^https?:\/\//i.test(card.recipe.image)
    ? card.recipe.image
    : absoluteUrl(LOGO_PATH);

  return {
    title,
    description,
    alternates: { canonical: path },
    // Not indexed: the page shows "Preparing…" and redirects to /print, so a
    // search engine sees an empty page titled with another site's recipe.
    // Followed, so links from it still count.
    robots: { index: false, follow: true },
    openGraph: { title: ogTitle, description, url: path, images: [image] },
    twitter: { title: ogTitle, description, images: [image] },
  };
}

function NotFoundState() {
  return (
    <div className="h-full flex flex-col">
      <SiteHeader backHref="/" sticky chrome="page" />
      <div className="flex-1 flex flex-col items-center justify-center gap-cp-4 text-center px-cp-6">
        <p className="font-bold text-cp-h2">We couldn&apos;t load this recipe link</p>
        <p className="text-ink-soft max-w-sm">
          Something went wrong on our end. Give it another try in a moment.
        </p>
        <Link href="/" className="btn btn-primary">
          Go to RecipePrinter
        </Link>
      </div>
    </div>
  );
}

export default async function SharedPrintPage({ params }: PageProps) {
  const { slug } = await params;
  // Reads the recipe exactly as it was saved — never re-parses
  // recipe.sourceUrl or hits the importer, so this stays fast and stable even
  // if the original source page changes or disappears.
  let card: Awaited<ReturnType<typeof fetchSharedRecipeCard>>;
  try {
    card = await fetchSharedRecipeCard(slug);
  } catch {
    // Couldn't ask. The link may be perfectly good, so say so here rather
    // than send someone home as if it were gone.
    return <NotFoundState />;
  }
  // A link that no longer exists (removed, deactivated, or mistyped) goes to
  // the homepage. Temporary on purpose: a browser caches a permanent redirect,
  // and a slug can be republished.
  if (!card) redirect("/");

  return <SharedRecipeCardRedirect card={card} />;
}
