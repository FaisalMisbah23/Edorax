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
  Rocket,
  Sparkles,
  Sprout,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import type { CatalogCourseSummary } from "@/shared/api/catalog";
import type { FirstRunGoal, FirstRunLevel } from "@/shared/api/learner";
import type { CourseCategory } from "@/shared/domain/enums";
import { COURSE_CATEGORY_INFO } from "@/lib/course-categories";
import {
  GOAL_OPTIONS,
  LEVEL_OPTIONS,
  PACE_OPTIONS,
  TASTE_QUESTIONS,
  availableDomains,
  recommendCourses,
  startHref,
} from "@/lib/first-run";
import { formatPriceCents } from "@/lib/format-price";
import { saveFirstRun } from "@/server/actions/first-run";
import { CourseCover } from "@/components/learn/course-cover";
import { Dot, type DotMood } from "@/components/brand/dot";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const GOAL_ICONS: Record<FirstRunGoal, LucideIcon> = { JOB: Briefcase, CAREER: Rocket, CURIOUS: Sparkles, ASSIGNED: Users };
const LEVEL_ICONS: Record<FirstRunLevel, LucideIcon> = { NEW: Sprout, SOME: Compass, WORK: Briefcase };
const DOMAIN_ICONS: Record<CourseCategory, LucideIcon> = { TECH: Code2, CLOUD_DEVOPS: Cloud, SOFT_SKILLS: Users };

type Step = "goal" | "domain" | "level" | "taste" | "plan";

const LEVEL_REASON: Record<FirstRunLevel, string> = {
  NEW: "you are new to it",
  SOME: "you have tried a little",
  WORK: "you already use it at work",
};

/** How long a tapped card stays highlighted before the next question slides in. */
const ADVANCE_MS = 220;

export function FirstRunWalkthrough({ name, courses }: { name: string; courses: CatalogCourseSummary[] }) {
  const router = useRouter();
  const domains = useMemo(
    () => availableDomains(courses, COURSE_CATEGORY_INFO.map((info) => info.value)),
    [courses]
  );
  // With one area there is nothing to choose, so that tap is skipped.
  const steps: Step[] = domains.length > 1 ? ["goal", "domain", "level", "taste", "plan"] : ["goal", "level", "taste", "plan"];
  const questionSteps = steps.filter((step) => step === "goal" || step === "domain" || step === "level");

  const [step, setStep] = useState<Step>("goal");
  const [goal, setGoal] = useState<FirstRunGoal | null>(null);
  const [domain, setDomain] = useState<CourseCategory | null>(domains.length === 1 ? domains[0]! : null);
  const [level, setLevel] = useState<FirstRunLevel | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [tasteAnswer, setTasteAnswer] = useState<string | null>(null);
  const [pace, setPace] = useState<5 | 10 | 20 | null>(null);
  const [leaving, startLeaving] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  // A real modal: the home page stays dimmed behind it and keyboard focus stays inside.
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

  const firstName = name.split(" ")[0] || name;
  const questionIndex = questionSteps.indexOf(step as (typeof questionSteps)[number]);

  function next() {
    const at = steps.indexOf(step);
    setPicked(null);
    setStep(steps[Math.min(at + 1, steps.length - 1)]!);
  }

  function back() {
    const at = steps.indexOf(step);
    if (at <= 0) return;
    setPicked(null);
    setTasteAnswer(null);
    setStep(steps[at - 1]!);
  }

  /** A tap answers and moves on by itself: no Next button. */
  function tap<T extends string>(value: T, save: (value: T) => void) {
    if (picked) return;
    setPicked(value);
    save(value);
    window.setTimeout(next, ADVANCE_MS);
  }

  function skipAll() {
    startLeaving(async () => {
      await saveFirstRun({ skipped: true });
      router.refresh();
    });
  }

  function finish(href: string | null) {
    if (!goal || !domain || !level) return;
    startLeaving(async () => {
      await saveFirstRun({ goal, domain, level, dailyMinutes: pace });
      if (href) router.push(href);
      else router.refresh();
    });
  }

  const mood: DotMood = step === "plan" ? "cheer" : step === "taste" ? "think" : "wave";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="first-run-heading"
      onCancel={(event) => {
        // Escape closes it the same way as the close button: skipped, never shown again.
        event.preventDefault();
        if (!leaving) skipAll();
      }}
      className="fixed inset-0 z-50 m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-4xl overflow-y-auto rounded-3xl sm:overflow-hidden border-0 bg-background p-0 text-foreground shadow-[0_24px_80px_-16px_rgba(0,0,0,0.45)] backdrop:bg-[#0b1030]/60 backdrop:backdrop-blur-[3px] sm:open:grid sm:grid-cols-[15rem_minmax(0,1fr)] sm:min-h-[min(600px,calc(100dvh-3rem))] lg:grid-cols-[17rem_minmax(0,1fr)] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-300"
    >
      <SidePanel step={step} mood={mood} />
      <div className="flex min-w-0 flex-col p-6 sm:max-h-[calc(100dvh-1.5rem)] sm:overflow-y-auto sm:p-9">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5" aria-hidden={step === "taste" || step === "plan"}>
          {questionSteps.map((item, index) => (
            <span
              key={item}
              className={cn(
                "h-2.5 rounded-full transition-all duration-300 motion-reduce:transition-none",
                index < questionIndex || questionIndex === -1 ? "w-8 bg-primary" : index === questionIndex ? "w-14 bg-primary" : "w-8 bg-muted-foreground/20"
              )}
            />
          ))}
          {questionIndex >= 0 ? (
            <span className="ml-3 text-sm font-medium tabular-nums text-muted-foreground">
              {questionIndex + 1} of {questionSteps.length}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-4 text-sm">
          {steps.indexOf(step) > 0 && step !== "plan" ? (
            <button type="button" onClick={back} className="font-medium text-muted-foreground hover:text-foreground">
              Back
            </button>
          ) : null}
          {step !== "plan" ? (
            <button type="button" onClick={skipAll} disabled={leaving} className="font-medium text-muted-foreground hover:text-foreground">
              Skip
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => (step === "plan" ? finish(null) : skipAll())}
            disabled={leaving}
            aria-label="Close"
            className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      <div key={step} className="mt-7 sm:my-auto sm:py-6 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-4 motion-safe:duration-300">
        <div className="flex items-start gap-5">
          <div className="min-w-0 flex-1">
            {step === "goal" ? (
              <>
                <p className="text-sm font-semibold text-primary">Hi {firstName}. 3 quick taps and your plan is ready.</p>
                <Heading refEl={headingRef}>What brings you here?</Heading>
                <CardGrid>
                  {GOAL_OPTIONS.map((option) => (
                    <ChoiceCard
                      key={option.value}
                      icon={GOAL_ICONS[option.value]}
                      label={option.label}
                      hint={option.hint}
                      selected={picked === option.value}
                      onClick={() => tap(option.value, setGoal)}
                    />
                  ))}
                </CardGrid>
              </>
            ) : null}

            {step === "domain" ? (
              <>
                <Heading refEl={headingRef}>Which area do you want to grow in?</Heading>
                <CardGrid>
                  {domains.map((value) => {
                    const info = COURSE_CATEGORY_INFO.find((item) => item.value === value)!;
                    return (
                      <ChoiceCard
                        key={value}
                        icon={DOMAIN_ICONS[value]}
                        label={info.label}
                        hint={info.description}
                        selected={picked === value}
                        onClick={() => tap(value, setDomain)}
                      />
                    );
                  })}
                </CardGrid>
              </>
            ) : null}

            {step === "level" ? (
              <>
                <Heading refEl={headingRef}>Where are you now?</Heading>
                <CardGrid>
                  {LEVEL_OPTIONS.map((option) => (
                    <ChoiceCard
                      key={option.value}
                      icon={LEVEL_ICONS[option.value]}
                      label={option.label}
                      hint={option.hint}
                      selected={picked === option.value}
                      onClick={() => tap(option.value, setLevel)}
                    />
                  ))}
                </CardGrid>
              </>
            ) : null}

            {step === "taste" && domain ? (
              <TasteStep
                domain={domain}
                headingRef={headingRef}
                answer={tasteAnswer}
                onAnswer={setTasteAnswer}
                onDone={next}
              />
            ) : null}

            {step === "plan" && domain && level && goal ? (
              <PlanStep
                courses={courses}
                goal={goal}
                domain={domain}
                level={level}
                pace={pace}
                onPace={setPace}
                leaving={leaving}
                onStart={finish}
                headingRef={headingRef}
              />
            ) : null}
          </div>
        </div>
      </div>
      </div>
    </dialog>
  );
}

function Heading({
  children,
  refEl,
  size = "lg",
}: {
  children: React.ReactNode;
  refEl: React.RefObject<HTMLHeadingElement | null>;
  /** lg for short questions; md for longer ones, so they stay on one or two lines. */
  size?: "lg" | "md";
}) {
  return (
    <h1
      id="first-run-heading"
      ref={refEl}
      tabIndex={-1}
      className={cn(
        "mt-2 font-semibold leading-tight tracking-tight outline-none",
        size === "lg" ? "text-2xl sm:text-3xl" : "text-xl sm:text-2xl"
      )}
    >
      {children}
    </h1>
  );
}

function CardGrid({ children }: { children: React.ReactNode }) {
  // An odd number of answers stacks in one column, so the grid never shows an empty slot.
  const columns = Children.count(children) % 2 === 0 ? "sm:grid-cols-2" : "";
  return <div className={cn("mt-7 grid gap-3", columns)}>{children}</div>;
}

const JOURNEY: ReadonlyArray<{ label: string; steps: readonly Step[] }> = [
  { label: "Tell us about you", steps: ["goal", "domain", "level"] },
  { label: "Try one quick question", steps: ["taste"] },
  { label: "Get your plan", steps: ["plan"] },
  { label: "Start lesson 1", steps: [] },
];

const PANEL_TEXT: Record<Step, { title: string; body: string }> = {
  goal: { title: "Let's find your first course", body: "Tap what fits. No typing, and you can change it later." },
  domain: { title: "Pick your area", body: "We only show courses you can start today." },
  level: { title: "Almost there", body: "We match the course to where you are, so it is not too easy or too hard." },
  taste: { title: "A quick warm-up", body: "Guess first. A wrong guess is fine, it helps you remember." },
  plan: { title: "Your plan is ready", body: "One course, one first lesson. Most people finish it in a few minutes." },
};

/** The blue side of the pop-up: the mascot, what this step is for, and where the learner is. */
function SidePanel({ step, mood }: { step: Step; mood: DotMood }) {
  const current = JOURNEY.findIndex((item) => item.steps.includes(step));
  const text = PANEL_TEXT[step];
  return (
    <aside className="relative hidden flex-col overflow-hidden bg-primary p-8 text-primary-foreground sm:flex">
      <span aria-hidden className="pointer-events-none absolute -bottom-16 -right-16 size-56 rounded-full bg-white/10" />
      <span aria-hidden className="pointer-events-none absolute -left-10 top-1/3 size-24 rounded-full bg-white/5" />
      <div key={step} className="relative motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300">
        <Dot mood={mood} size={88} />
        <p className="mt-6 text-xl font-semibold leading-snug">{text.title}</p>
        <p className="mt-2 text-sm leading-6 text-primary-foreground/80">{text.body}</p>
      </div>
      <ol className="relative mt-auto space-y-3 pt-8 text-sm">
        {JOURNEY.map((item, index) => {
          const done = index < current;
          const now = index === current;
          return (
            <li key={item.label} className={cn("flex items-center gap-3", !done && !now && "text-primary-foreground/60")}>
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold",
                  done && "border-white bg-white text-primary",
                  now && "border-white bg-white/15",
                  !done && !now && "border-white/40"
                )}
              >
                {done ? <Check className="size-3.5" aria-hidden /> : index + 1}
              </span>
              <span className={cn(now && "font-semibold")}>{item.label}</span>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}

/** Moves the card's glow to the mouse. Only a CSS variable changes, so React does not re-render. */
function followPointer(event: React.PointerEvent<HTMLElement>) {
  const box = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty("--mx", `${event.clientX - box.left}px`);
  event.currentTarget.style.setProperty("--my", `${event.clientY - box.top}px`);
}

/** A soft blue light under the mouse. Hidden for touch, and for people who ask for less motion. */
function Glow() {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-200 group-hover:opacity-100 motion-reduce:hidden"
      style={{
        background:
          "radial-gradient(260px circle at var(--mx, 50%) var(--my, 50%), color-mix(in oklab, var(--primary) 16%, transparent), transparent 70%)",
      }}
    />
  );
}

function ChoiceCard({
  icon: Icon,
  label,
  hint,
  selected,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  hint: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onPointerMove={followPointer}
      aria-pressed={selected}
      className={cn(
        "group relative isolate flex min-h-[4.5rem] overflow-hidden w-full items-center gap-3.5 rounded-2xl border-2 bg-card p-4 text-left outline-none transition-all duration-150 motion-reduce:transition-none",
        "hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-[0_12px_30px_-14px_color-mix(in_oklab,var(--primary)_55%,transparent)] focus-visible:ring-2 focus-visible:ring-ring active:translate-y-0",
        selected && "border-primary bg-primary/5"
      )}
    >
      <Glow />
      <span
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-primary transition-all duration-200 group-hover:scale-105 group-hover:bg-primary group-hover:text-primary-foreground motion-reduce:transition-none motion-reduce:group-hover:scale-100",
          selected && "bg-primary text-primary-foreground"
        )}
      >
        {selected ? <Check className="size-5" aria-hidden /> : <Icon className="size-5" aria-hidden />}
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold leading-snug">{label}</span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{hint}</span>
      </span>
    </button>
  );
}

function TasteStep({
  domain,
  headingRef,
  answer,
  onAnswer,
  onDone,
}: {
  domain: CourseCategory;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  answer: string | null;
  onAnswer: (id: string) => void;
  onDone: () => void;
}) {
  const question = TASTE_QUESTIONS[domain];
  const right = answer === question.correct;
  return (
    <>
      <p className="text-sm font-semibold text-primary">One quick question while we build your plan</p>
      <Heading refEl={headingRef} size="md">{question.question}</Heading>
      <div className="mt-7 grid gap-3">
        {question.options.map((option) => {
          const isAnswer = option.id === question.correct;
          const chosen = answer === option.id;
          return (
            <button
              key={option.id}
              type="button"
              disabled={answer !== null}
              onClick={() => onAnswer(option.id)}
              onPointerMove={followPointer}
              className={cn(
                "group relative isolate flex min-h-14 overflow-hidden w-full items-center gap-3 rounded-2xl border-2 bg-card px-4 py-3 text-left text-[15px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                answer === null && "hover:border-primary/60",
                answer !== null && isAnswer && "border-primary bg-primary/5 ring-2 ring-primary",
                answer !== null && chosen && !isAnswer && "border-border opacity-70",
                answer !== null && !chosen && !isAnswer && "opacity-50"
              )}
            >
              {answer === null ? <Glow /> : null}
              <span className="flex-1">{option.label}</span>
              {answer !== null && isAnswer ? <Check className="size-5 shrink-0 text-primary" aria-hidden /> : null}
            </button>
          );
        })}
      </div>
      <div aria-live="polite">
        {answer !== null ? (
          <div className="mt-6 rounded-2xl border bg-muted/40 p-5 sm:p-6 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300">
            <p className="text-sm font-semibold">{right ? "Exactly right." : "Good guess. Here is the answer."}</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">{question.reveal}</p>
            <button type="button" onClick={onDone} className={cn(buttonVariants({ size: "lg" }), "mt-4 min-h-11")}>
              See my plan
              <ArrowRight className="size-4" aria-hidden />
            </button>
          </div>
        ) : (
          <button type="button" onClick={onDone} className="mt-4 text-sm font-medium text-muted-foreground hover:text-foreground">
            Skip this question
          </button>
        )}
      </div>
    </>
  );
}

function PlanStep({
  courses,
  goal,
  domain,
  level,
  pace,
  onPace,
  leaving,
  onStart,
  headingRef,
}: {
  courses: CatalogCourseSummary[];
  goal: FirstRunGoal;
  domain: CourseCategory;
  level: FirstRunLevel;
  pace: 5 | 10 | 20 | null;
  onPace: (minutes: 5 | 10 | 20 | null) => void;
  leaving: boolean;
  onStart: (href: string | null) => void;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  const { main, others, inDomain } = recommendCourses(courses, { domain, level });
  const areaLabel = COURSE_CATEGORY_INFO.find((info) => info.value === domain)?.label ?? "this area";
  const levelText = LEVEL_REASON[level];
  const reason = inDomain
    ? `Because you picked ${areaLabel} and ${levelText}.`
    : `We are still adding ${areaLabel} courses. This is the best place to start today.`;

  if (!main) {
    return (
      <>
        <Heading refEl={headingRef}>You are all set</Heading>
        <p className="mt-2 text-base text-muted-foreground">New courses are on the way. Open the catalog any time.</p>
        <button type="button" onClick={() => onStart("/catalog")} className={cn(buttonVariants({ size: "lg" }), "mt-6 min-h-11")}>
          Browse courses
        </button>
      </>
    );
  }

  const isFree = main.pricingType === "FREE";
  const meta = [
    main.difficulty,
    main.estimatedHours ? `${main.estimatedHours} ${main.estimatedHours === 1 ? "hour" : "hours"}` : null,
    `${main.chapterCount} ${main.chapterCount === 1 ? "lesson" : "lessons"}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <p className="text-sm font-semibold text-primary">Your plan is ready</p>
      <Heading refEl={headingRef}>{isFree ? "Lesson 1 is waiting" : "Your best first course"}</Heading>
      <p className="mt-2 text-base text-muted-foreground">{reason}</p>
      {goal === "ASSIGNED" ? (
        <p className="mt-2 text-sm text-muted-foreground">
          If your mentor or team sent you an invite link, open it to join their course. Until then, this is a good start.
        </p>
      ) : null}

      <article className="mt-7 overflow-hidden rounded-2xl border-2 border-primary/40 bg-card">
        <div className="grid md:grid-cols-[12rem_minmax(0,1fr)]">
          <div className="relative min-w-0 overflow-hidden">
            <CourseCover coverUrl={main.coverUrl} title={main.title} aspect="video" className="aspect-[3/1] min-h-0 rounded-none md:absolute md:inset-0 md:aspect-auto md:h-full md:w-full" />
          </div>
          <div className="p-6 sm:p-7">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <BookOpen className="size-4" aria-hidden />
              <span>{meta}</span>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-foreground">
                {isFree ? "Free" : formatPriceCents(main.priceCents, main.currency)}
              </span>
            </div>
            <h2 className="mt-2 text-xl font-semibold leading-snug tracking-tight">{main.title}</h2>
            {main.description ? <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-muted-foreground">{main.description}</p> : null}
            <button
              type="button"
              disabled={leaving}
              onClick={() => onStart(startHref(main))}
              className={cn(buttonVariants({ size: "lg" }), "mt-5 min-h-12 w-full justify-center px-7 text-base sm:w-auto")}
            >
              {leaving ? "Opening..." : isFree ? "Start lesson 1" : "See the course"}
              <ArrowRight className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      </article>

      <ol className="mt-7 space-y-3">
        <PlanItem done label="Tell us about you" />
        <PlanItem label={isFree ? `Finish lesson 1 of ${main.title}` : `Look at ${main.title}`} />
        <li className="flex flex-wrap items-center gap-3">
          <PlanMark done={pace !== null} />
          <span className="text-sm font-medium">Make it a habit:</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Daily pace">
            {PACE_OPTIONS.map((option) => (
              <button
                key={option.minutes}
                type="button"
                aria-pressed={pace === option.minutes}
                onClick={() => onPace(pace === option.minutes ? null : option.minutes)}
                className={cn(
                  "min-h-9 rounded-full border px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  pace === option.minutes ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:border-primary/60"
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </li>
      </ol>

      <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-5 text-sm">
        {others.length ? <span className="text-muted-foreground">Or start with:</span> : null}
        {others.map((course) => (
          <button
            key={course.id}
            type="button"
            disabled={leaving}
            onClick={() => onStart(startHref(course))}
            className="font-medium text-primary hover:underline"
          >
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

function PlanMark({ done = false }: { done?: boolean }) {
  return (
    <span
      className={cn(
        "grid size-6 shrink-0 place-items-center rounded-full border-2",
        done ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/30"
      )}
      aria-hidden
    >
      {done ? <Check className="size-3.5" /> : null}
    </span>
  );
}

function PlanItem({ label, done = false }: { label: string; done?: boolean }) {
  return (
    <li className="flex items-center gap-3">
      <PlanMark done={done} />
      <span className={cn("text-sm", done ? "text-muted-foreground line-through" : "font-medium")}>{label}</span>
      {done ? <span className="sr-only">(done)</span> : null}
    </li>
  );
}
