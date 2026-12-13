import type { Metadata } from "next";
import { GuidesIndex } from "@/components/marketing/edorax/guide-page";
import { SITE_SHARE_IMAGE } from "@/lib/site";

const DESCRIPTION = "Career guides for engineering roles: what the job is, what employers ask for in their own postings, and which courses build each skill.";

export const metadata: Metadata = {
  title: "Career guides for engineering roles",
  description: DESCRIPTION,
  alternates: { canonical: "/guides" },
  openGraph: { title: "Career guides · Edorax", description: DESCRIPTION, url: "/guides", images: [SITE_SHARE_IMAGE] },
};

export default function GuidesPage() {
  return <GuidesIndex />;
}
