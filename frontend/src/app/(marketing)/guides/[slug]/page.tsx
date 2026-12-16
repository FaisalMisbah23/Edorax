import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SITE_SHARE_IMAGE, SITE_URL } from "@/lib/site";
import { GuidePage } from "@/components/marketing/edorax/guide-page";
import { GUIDES, findGuide, guidePath } from "@/components/marketing/edorax/guides";

// One page per career guide, all drawn by the same layout from the entries in guides.ts.
// Built ahead of time; an unknown slug is a 404.
export const dynamicParams = false;

const LT_ESCAPE = String.fromCharCode(92) + "u003c";

export function generateStaticParams() {
  return GUIDES.map((guide) => ({ slug: guide.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const guide = findGuide(slug);
  if (!guide) return {};
  const path = guidePath(guide.slug);
  return {
    title: guide.seo.title,
    description: guide.seo.description,
    alternates: { canonical: path },
    openGraph: { type: "article", title: `${guide.seo.title} · Edorax`, description: guide.seo.description, url: path, images: [SITE_SHARE_IMAGE] },
  };
}

export default async function GuideLandingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = findGuide(slug);
  if (!guide) notFound();
  const url = `${SITE_URL}${guidePath(guide.slug)}`;
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: guide.seo.title,
      description: guide.seo.description,
      dateModified: guide.checked,
      mainEntityOfPage: url,
      publisher: { "@type": "Organization", name: "Edorax", url: SITE_URL },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: guide.questions.map(([q, answer]) => ({
        "@type": "Question",
        name: q,
        acceptedAnswer: { "@type": "Answer", text: answer },
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Guides", item: `${SITE_URL}/guides` },
        { "@type": "ListItem", position: 2, name: guide.name, item: url },
      ],
    },
  ];
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, LT_ESCAPE) }} />
      <GuidePage guide={guide} />
    </>
  );
}
