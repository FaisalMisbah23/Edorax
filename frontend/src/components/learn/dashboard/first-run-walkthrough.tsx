"use client";

import { Children, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Check,
  Cloud,
  Code2,
  Compass,
  GraduationCap,
  HeartPulse,
  HelpCircle,
  MoreHorizontal,
  Palette,
  Presentation,
  Search,
  Sprout,
  Store,
  TrendingUp,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import type { CatalogCourseSummary } from "@/shared/api/catalog";
import type { FirstRunField, FirstRunLevel, FirstRunOccupation } from "@/shared/api/learner";
import type { CourseCategory } from "@/shared/domain/enums";
import { COURSE_CATEGORY_INFO } from "@/lib/course-categories";
import {
  FIELD_OPTIONS,
  LEVEL_OPTIONS,
  LOOKING_FOR_TEXT,
  OCCUPATION_OPTIONS,
  PACE_OPTIONS,
  lookingForOrder,
  recommendCourses,
  recommendationReason,
  startHref,
  suggestedArea,
} from "@/lib/first-run";
import { formatPriceCents } from "@/lib/format-price";
import { saveFirstRun } from "@/server/actions/first-run";
import { CourseCover } from "@/components/learn/course-cover";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const OCCUPATION_ICONS: Record<FirstRunOccupation, LucideIcon> = {
  STUDENT: GraduationCap,
  WORKING: Briefcase,
  JOB_SEEKING: Search,
  OWN_BUSINESS: Store,
};
const FIELD_ICONS: Record<FirstRunField, LucideIcon> = {
  SOFTWARE: Code2,
  BUSINESS: TrendingUp,
  DESIGN: Palette,
  EDUCATION: Presentation,
  HEALTH: HeartPulse,
  OTHER: MoreHorizontal,
};
const AREA_ICONS: Record<CourseCategory, LucideIcon> = { TECH: Code2, CLOUD_DEVOPS: Cloud, SOFT_SKILLS: Users };
const LEVEL_ICONS: Record<FirstRunLevel, LucideIcon> = { NEW: Sprout, SOME: Compass, WORK: Briefcase };

type Step = "occupation" | "field" | "lookingFor" | "level" | "result";

/** How long a tapped card stays highlighted before the next question comes in. */
const ADVANCE_MS = 220;

/**
 * First visit: four tap-only questions about the learner, then one course chosen from the answers
 * and a "Start lesson 1" button. Each answer changes the result, and the result says why.
 */
export function FirstRunWalkthrough({ name, courses }: { name: string; courses: CatalogCourseSummary[] }) {
  const router = useRouter();
  const [occupation, setOccupation] = useState<FirstRunOccupation | null>(null);
  const [field, setField] = useState<FirstRunField | null>(null);
  const [lookingFor, setLookingFor] = useState<CourseCategory | null | undefined>(undefined);
  const [level, setLevel] = useState<FirstRunLevel | null>(null);
  const [pace, setPace] = useState<5 | 10 | 20>(10);
  const [step, setStep] = useState<Step>("occupation");
  const [picked, setPicked] = useState<string | null>(null);
  const [leaving, startLeaving] = useTransition();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstName = name.split(" ")[0] || name;

  const areas = useMemo(() => lookingForOrder(courses, field), [courses, field]);
  // With one area there is nothing to choose, so that question is skipped.
  const steps: Step[] = areas.length > 1 ? ["occupation", "field", "lookingFor", "level", "result"] : ["occupation", "field", "level", "result"];
  const questions: Step[] = steps.filter((item) => item !== "result");
  const questionIndex = questions.indexOf(step);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  function go(offset: 1 | -1) {
    const at = steps.indexOf(step);
    setPicked(null);
    setStep(steps[Math.max(0, Math.min(steps.length - 1, at + offset))]!);
  }

  /** A tap answers and moves on by itself: no Next button. */
  function tap<T>(key: string, value: T, save: (value: T) => void) {
    if (picked) return;
    setPicked(key);
    save(value);
    window.setTimeout(() => go(1), ADVANCE_MS);
  }

  function close() {
    if (leaving) return;
    startLeaving(async () => {
      await saveFirstRun({ skipped: true });
      router.refresh();
    });
  }

  function finish(course: CatalogCourseSummary | null) {
    if (!occupation || !field || !level || leaving) return;
    startLeaving(async () => {
      await saveFirstRun({
        occupation,
        field,
        lookingFor: lookingFor ?? (areas.length === 1 ? areas[0]! : null),
        level,
        dailyMinutes: pace,
        course: course?.slug ?? null,
      });
      if (course) router.push(startHref(course));
      else router.refresh();
    });
  }

  const popular = suggestedArea(field, areas);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="first-run-heading"
      onCancel={(event) => {
        // Escape closes it the same way as the close button: never shown again.
        event.preventDefault();
        close();
      }}
      className="fixed inset-0 z-50 m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto rounded-lg border border-border bg-background p-6 text-foreground backdrop:bg-[#0A0F2C]/55 sm:p-9 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-300"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1" aria-hidden>
          {questions.map((item, index) => (
            <span
              key={item}
              className={cn("h-1.5 w-10 transition-colors duration-300", index <= questionIndex || step === "result" ? "bg-primary" : "bg-border")}
            />
          ))}
          {questionIndex >= 0 ? (
            <span className="ml-3 text-sm font-medium tabular-nums text-muted-foreground">
              {questionIndex + 1} of {questions.length}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-4 text-sm">
          {questionIndex > 0 ? (
            <button type="button" onClick={() => go(-1)} className="font-medium text-muted-foreground hover:text-foreground">
              Back
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => (step === "result" ? finish(null) : close())}
            disabled={leaving}
            aria-label="Close"
            className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      <div
        key={step}
        className="mt-7 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1.5 motion-safe:duration-300 motion-safe:ease-out"
      >
        {step === "occupation" ? (
          <>
            <p className="text-sm font-medium text-muted-foreground">Hi {firstName}. 4 quick taps and I will pick your first course.</p>
            <Heading refEl={headingRef}>What do you do?</Heading>
            <Choices>
              {OCCUPATION_OPTIONS.map((option) => (
                <ChoiceCard
                  key={option.value}
                  icon={OCCUPATION_ICONS[option.value]}
                  label={option.label}
                  hint={option.hint}
                  selected={picked === option.value}
                  onClick={() => tap(option.value, option.value, setOccupation)}
                />
              ))}
            </Choices>
          </>
        ) : null}

        {step === "field" ? (
          <>
            <Heading refEl={headingRef}>{occupation === "STUDENT" ? "What do you study?" : "What field are you in?"}</Heading>
            <Choices>
              {FIELD_OPTIONS.map((option) => (
                <ChoiceCard
                  key={option.value}
                  icon={FIELD_ICONS[option.value]}
                  label={option.label}
                  selected={picked === option.value}
                  onClick={() => tap(option.value, option.value, setField)}
                />
              ))}
            </Choices>
          </>
        ) : null}

        {step === "lookingFor" ? (
          <>
            <Heading refEl={headingRef}>What are you looking to learn?</Heading>
            <Choices>
              {areas.map((area) => (
                <ChoiceCard
                  key={area}
                  icon={AREA_ICONS[area]}
                  label={LOOKING_FOR_TEXT[area].label}
                  hint={LOOKING_FOR_TEXT[area].hint}
                  badge={area === popular ? "Fits your field" : undefined}
                  selected={picked === area}
                  onClick={() => tap(area, area, setLookingFor)}
                />
              ))}
              <ChoiceCard
                icon={HelpCircle}
                label="Not sure yet"
                hint="Pick from my field"
                selected={picked === "unsure"}
                onClick={() => tap("unsure", null, setLookingFor)}
              />
            </Choices>
          </>
        ) : null}

        {step === "level" ? (
          <>
            <Heading refEl={headingRef}>How much do you know already?</Heading>
            <Choices>
              {LEVEL_OPTIONS.map((option) => (
                <ChoiceCard
                  key={option.value}
                  icon={LEVEL_ICONS[option.value]}
                  label={option.label}
                  hint={option.hint}
                  selected={picked === option.value}
                  onClick={() => tap(option.value, option.value, setLevel)}
                />
              ))}
            </Choices>
          </>
        ) : null}

        {step === "result" && occupation && field && level ? (
          <Result
            courses={courses}
            answers={{ occupation, field, lookingFor: lookingFor ?? null, level }}
            pace={pace}
            onPace={setPace}
            leaving={leaving}
            onStart={finish}
            headingRef={headingRef}
          />
        ) : null}
      </div>
    </dialog>
  );
}

function Heading({ children, refEl }: { children: React.ReactNode; refEl: React.RefObject<HTMLHeadingElement | null> }) {
  return (
    <h1 id="first-run-heading" ref={refEl} tabIndex={-1} className="mt-2 text-2xl font-semibold leading-tight tracking-tight outline-none sm:text-3xl">
      {children}
    </h1>
  );
}

function Choices({ children }: { children: React.ReactNode }) {
  // An odd number of answers stacks in one column, so the grid never shows an empty slot.
  const columns = Children.count(children) % 2 === 0 ? "sm:grid-cols-2" : "";
  return <div className={cn("mt-6 grid gap-3", columns)}>{children}</div>;
}

function ChoiceCard({
  icon: Icon,
  label,
  hint,
  badge,
  selected,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  hint?: string;
  badge?: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "group flex min-h-16 w-full items-center gap-3.5 rounded-lg border border-border bg-card p-4 text-left outline-none transition-colors duration-150 motion-reduce:transition-none",
        "hover:border-primary focus-visible:ring-2 focus-visible:ring-ring",
        selected && "border-primary bg-secondary"
      )}
    >
      <span
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-lg bg-secondary text-primary transition-colors duration-150 group-hover:bg-primary group-hover:text-primary-foreground motion-reduce:transition-none",
          selected && "bg-primary text-primary-foreground"
        )}
      >
        {selected ? <Check className="size-5" aria-hidden /> : <Icon className="size-5" aria-hidden />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold leading-snug">{label}</span>
        {hint ? <span className="mt-0.5 block text-sm text-muted-foreground">{hint}</span> : null}
        {badge ? <span className="mt-1.5 inline-block rounded-sm bg-[#FFC933] px-1.5 py-0.5 text-xs font-semibold text-[#0A0F2C]">{badge}</span> : null}
      </span>
      <ArrowRight
        className="size-4 shrink-0 -translate-x-1 text-primary opacity-0 transition duration-150 group-hover:translate-x-0 group-hover:opacity-100 motion-reduce:transition-none"
        aria-hidden
      />
    </button>
  );
}

function Result({
  courses,
  answers,
  pace,
  onPace,
  leaving,
  onStart,
  headingRef,
}: {
  courses: CatalogCourseSummary[];
  answers: { occupation: FirstRunOccupation; field: FirstRunField; lookingFor: CourseCategory | null; level: FirstRunLevel };
  pace: 5 | 10 | 20;
  onPace: (minutes: 5 | 10 | 20) => void;
  leaving: boolean;
  onStart: (course: CatalogCourseSummary | null) => void;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  const { main, others, area } = recommendCourses(courses, answers);
  const areaLabel = area ? (COURSE_CATEGORY_INFO.find((info) => info.value === area)?.label ?? null) : null;

  if (!main) {
    return (
      <>
        <Heading refEl={headingRef}>You are all set</Heading>
        <p className="mt-2 text-base text-muted-foreground">New courses are on the way. Open the catalog any time.</p>
        <button type="button" onClick={() => onStart(null)} className={cn(buttonVariants({ size: "lg" }), "mt-6 min-h-11")}>
          Go to my home
        </button>
      </>
    );
  }

  const free = main.pricingType === "FREE";
  const meta = [
    main.difficulty,
    main.estimatedHours ? `${main.estimatedHours} ${main.estimatedHours === 1 ? "hour" : "hours"}` : null,
    `${main.chapterCount} ${main.chapterCount === 1 ? "lesson" : "lessons"}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <p className="text-sm font-medium text-muted-foreground">Picked for you</p>
      <Heading refEl={headingRef}>{free ? "Start with this course" : "Your best first course"}</Heading>
      <p className="mt-2 text-[15px] text-muted-foreground">{recommendationReason(answers, areaLabel, Boolean(main.projectGoal))}</p>

      <article className="mt-6 overflow-hidden rounded-lg border border-primary bg-card">
        <div className="grid sm:grid-cols-[11rem_minmax(0,1fr)]">
          <div className="relative min-w-0 overflow-hidden">
            <CourseCover
              coverUrl={main.coverUrl}
              title={main.title}
              aspect="video"
              className="aspect-[3/1] min-h-0 rounded-none sm:absolute sm:inset-0 sm:aspect-auto sm:h-full sm:w-full"
            />
          </div>
          <div className="p-5">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <BookOpen className="size-4" aria-hidden />
              <span>{meta}</span>
              <span className="rounded-sm bg-secondary px-1.5 py-0.5 text-xs font-semibold text-foreground">
                {free ? "Free" : formatPriceCents(main.priceCents, main.currency)}
              </span>
            </div>
            <h2 className="mt-2 text-lg font-semibold leading-snug tracking-tight">{main.title}</h2>
            {main.description ? <p className="mt-1 line-clamp-2 text-sm leading-6 text-muted-foreground">{main.description}</p> : null}
            <button
              type="button"
              disabled={leaving}
              onClick={() => onStart(main)}
              className={cn(buttonVariants({ size: "lg" }), "mt-4 min-h-11 w-full justify-center sm:w-auto")}
            >
              {leaving ? "Opening..." : free ? "Start lesson 1" : "See the course"}
              <ArrowRight className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      </article>

      <div className="mt-5 flex flex-wrap items-center gap-2 text-sm">
        <span className="mr-1 font-medium">Daily goal:</span>
        {PACE_OPTIONS.map((option) => (
          <button
            key={option.minutes}
            type="button"
            aria-pressed={pace === option.minutes}
            onClick={() => onPace(option.minutes)}
            className={cn(
              "min-h-9 rounded-lg border px-3 font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
              pace === option.minutes ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-primary"
            )}
          >
            {option.label}
          </button>
        ))}
        <span className="text-muted-foreground">Change it any time.</span>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-5 text-sm">
        {others.length ? <span className="text-muted-foreground">Or start with:</span> : null}
        {others.map((course) => (
          <button key={course.id} type="button" disabled={leaving} onClick={() => onStart(course)} className="font-medium text-primary hover:underline">
            {course.title}
          </button>
        ))}
        <button type="button" disabled={leaving} onClick={() => onStart(null)} className="ml-auto font-medium text-muted-foreground hover:text-foreground">
          Go to my home
        </button>
      </div>
    </>
  );
}
