import type { Metadata } from "next";
import { AboutPageView } from "@/components/marketing/edorax/about-page";
import { ABOUT_META_DESCRIPTION, buildAboutJsonLd } from "@/lib/geo";
import { getHomeCatalogResult } from "@/lib/home-catalog";
import { SITE_SHARE_IMAGE } from "@/lib/site";
import { visualLabGroups } from "@/lib/visual-labs";
import { homeRouteForRole } from "@/server/auth/access-rules";
import { getSessionUser } from "@/server/auth/guards";

export const metadata: Metadata = {
  title: "About Edorax",
  description: ABOUT_META_DESCRIPTION,
  alternates: { canonical: "/about" },
  openGraph: {
    type: "website",
    title: "About Edorax",
    description: ABOUT_META_DESCRIPTION,
    url: "/about",
    images: [SITE_SHARE_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: "About Edorax",
    description: ABOUT_META_DESCRIPTION,
    images: [SITE_SHARE_IMAGE],
  },
};

const SHELL_LAB_COUNT = 46;
const LT_ESCAPE = String.fromCharCode(92) + "u003c";

export default async function AboutPage() {
  const [user, catalogResult] = await Promise.all([getSessionUser(), getHomeCatalogResult()]);
  const dashboardHref = user ? homeRouteForRole(user.role) : null;
  const visualLabCount = visualLabGroups().reduce((sum, group) => sum + group.labs.length, 0);
  const courseCount = catalogResult.courses.length;
  const totalHours = catalogResult.courses.reduce((sum, course) => sum + (course.estimatedHours ?? 0), 0);
  const jsonLd = buildAboutJsonLd();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, LT_ESCAPE) }}
      />
      <AboutPageView
        dashboardHref={dashboardHref}
        stats={{
          courseCount,
          totalHours,
          visualLabCount,
          shellLabCount: SHELL_LAB_COUNT,
        }}
      />
    </>
  );
}
