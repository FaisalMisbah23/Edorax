import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import type { CatalogCourseSummary } from "@/shared/api/catalog";
import { formatPriceCents } from "@/lib/format-price";
import { startHref } from "@/lib/first-run";
import { CourseCover } from "@/components/learn/course-cover";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The courses page right after the first-visit questions: one clear first step, then the rest of
 * the learner's area. No category tiles or filters, so there is one obvious thing to do.
 */
export function CatalogWelcome({
  firstName,
  reason,
  main,
  more,
  areaLabel,
  children,
}: {
  firstName: string | null;
  reason: string;
  main: CatalogCourseSummary;
  more: number;
  areaLabel: string | null;
  /** The grid of the other courses, drawn by the catalog page. */
  children: React.ReactNode;
}) {
  const free = main.pricingType === "FREE";
  const meta = [
    main.difficulty,
    main.estimatedHours ? `${main.estimatedHours} ${main.estimatedHours === 1 ? "hour" : "hours"}` : null,
    `${main.chapterCount} ${main.chapterCount === 1 ? "lesson" : "lessons"}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
      <header>
        <p className="text-sm font-medium text-muted-foreground">Picked from your answers</p>
        <h1 className="mt-1 text-[28px] leading-tight tracking-[-0.035em] sm:text-[36px]">
          {firstName ? `Courses for you, ${firstName}` : "Courses for you"}
        </h1>
        <p className="mt-2 max-w-2xl text-base text-muted-foreground">{reason}</p>
      </header>

      <article className="mt-7 overflow-hidden rounded-lg border border-primary bg-card">
        <div className="grid md:grid-cols-[18rem_minmax(0,1fr)]">
          <div className="relative min-w-0 overflow-hidden">
            <CourseCover
              coverUrl={main.coverUrl}
              title={main.title}
              aspect="video"
              className="aspect-[3/1] min-h-0 rounded-none md:absolute md:inset-0 md:aspect-auto md:h-full md:w-full"
            />
          </div>
          <div className="p-6">
            <span className="inline-block rounded-sm bg-[#FFC933] px-2 py-0.5 text-xs font-semibold text-[#0A0F2C]">Best first step</span>
            <h2 className="mt-3 text-xl leading-snug tracking-[-0.02em] sm:text-2xl">{main.title}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <BookOpen className="size-4" aria-hidden />
              <span>{meta}</span>
              <span className="rounded-sm bg-secondary px-1.5 py-0.5 text-xs font-semibold text-foreground">
                {free ? "Free" : formatPriceCents(main.priceCents, main.currency)}
              </span>
            </div>
            {main.description ? <p className="mt-3 line-clamp-3 text-[15px] leading-6 text-muted-foreground">{main.description}</p> : null}
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link href={startHref(main)} className={cn(buttonVariants({ size: "lg" }), "min-h-11")}>
                {free ? "Start lesson 1" : "See the course"}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link href={`/catalog/${main.slug}`} className="text-sm font-medium text-primary hover:underline">
                What is inside
              </Link>
            </div>
          </div>
        </div>
      </article>

      {more > 0 ? (
        <section aria-labelledby="welcome-more" className="mt-10">
          <h2 id="welcome-more" className="text-xl tracking-[-0.02em]">
            {areaLabel ? `More ${areaLabel} courses` : "More courses to try"}
          </h2>
          {children}
        </section>
      ) : null}

      <p className="mt-10 border-t border-border pt-5 text-sm text-muted-foreground">
        Looking for something else?{" "}
        <Link href="/catalog" className="font-medium text-primary hover:underline">
          Browse all courses
        </Link>
      </p>
    </div>
  );
}
