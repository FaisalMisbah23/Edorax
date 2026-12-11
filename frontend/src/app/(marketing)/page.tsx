import type { Metadata } from "next";
import { SITE_SHARE_IMAGE } from "@/lib/site";
import { buildHomeJsonLd } from "@/lib/geo";
import { EdoraxLanding } from "@/components/marketing/edorax/edorax-landing";
import { getSessionUser } from "@/server/auth/guards";
import { homeRouteForRole } from "@/server/auth/access-rules";

export const metadata: Metadata = {
  title: { absolute: "Edorax: every lesson starts with a question" },
  description: "Courses you read, play, hear and prove, plus visual, guided and shell labs. Try every kind from the home page, no account needed.",
  alternates: { canonical: "/" },
  openGraph: { title: "Edorax: every lesson starts with a question", url: "/", images: [SITE_SHARE_IMAGE] },
};

// Inline JSON must not contain raw "<" so script tags cannot close prematurely.
const LT_ESCAPE = String.fromCharCode(92) + "u003c";

export default async function HomePage() {
  const user = await getSessionUser();
  const dashboardHref = user ? homeRouteForRole(user.role) : null;
  const jsonLd = buildHomeJsonLd();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, LT_ESCAPE) }} />
      <EdoraxLanding dashboardHref={dashboardHref} />
    </>
  );
}
