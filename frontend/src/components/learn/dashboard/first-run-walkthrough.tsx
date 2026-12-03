"use client";

import { Children, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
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
  lookingForOrder,
  suggestedArea,
  welcomeHref,
} from "@/lib/first-run";
import { saveFirstRun } from "@/server/actions/first-run";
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

type Step = "occupation" | "field" | "lookingFor" | "level";

/** How long a tapped card stays highlighted before the next question comes in. */
const ADVANCE_MS = 220;

/**
 * First visit: four tap-only questions about the learner. The last tap saves the answers and
 * opens the courses page in its clean first-visit view, ranked from those answers.
 */
export function FirstRunWalkthrough({ name, courses }: { name: string; courses: CatalogCourseSummary[] }) {
  const router = useRouter();
  const [occupation, setOccupation] = useState<FirstRunOccupation | null>(null);
  const [field, setField] = useState<FirstRunField | null>(null);
  const [lookingFor, setLookingFor] = useState<CourseCategory | null | undefined>(undefined);
  const [step, setStep] = useState<Step>("occupation");
  const [picked, setPicked] = useState<string | null>(null);
  const [leaving, startLeaving] = useTransition();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstName = name.split(" ")[0] || name;

  const areas = useMemo(() => lookingForOrder(courses, field), [courses, field]);
  // With one area there is nothing to choose, so that question is skipped.
  const steps: Step[] = areas.length > 1 ? ["occupation", "field", "lookingFor", "level"] : ["occupation", "field", "level"];
  const questionIndex = steps.indexOf(step);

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

  /** The last answer: save everything and open the courses page picked from the answers. */
  function finish(chosenLevel: FirstRunLevel) {
    if (!occupation || !field || leaving) return;
    setPicked(chosenLevel);
    const chosenArea = lookingFor ?? (areas.length === 1 ? areas[0]! : null);
    const answers = { occupation, field, lookingFor: chosenArea, level: chosenLevel };
    const area = chosenArea ?? suggestedArea(field, areas);
    const areaParam = COURSE_CATEGORY_INFO.find((info) => info.value === area)?.param ?? null;
    startLeaving(async () => {
      await saveFirstRun(answers);
      router.push(welcomeHref(answers, areaParam));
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
          {steps.map((item, index) => (
            <span
              key={item}
              className={cn("h-1.5 w-10 transition-colors duration-300", index <= questionIndex ? "bg-primary" : "bg-border")}
            />
          ))}
          {questionIndex >= 0 ? (
            <span className="ml-3 text-sm font-medium tabular-nums text-muted-foreground">
              {questionIndex + 1} of {steps.length}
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
            onClick={close}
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
            <p className="text-sm font-medium text-muted-foreground">Hi {firstName}. {steps.length} quick taps and I will show the courses for you.</p>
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
            {leaving ? <p className="sr-only" role="status">Opening your courses</p> : null}
            <Choices>
              {LEVEL_OPTIONS.map((option) => (
                <ChoiceCard
                  key={option.value}
                  icon={LEVEL_ICONS[option.value]}
                  label={option.label}
                  hint={option.hint}
                  selected={picked === option.value}
                  onClick={() => finish(option.value)}
                />
              ))}
            </Choices>
          </>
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
