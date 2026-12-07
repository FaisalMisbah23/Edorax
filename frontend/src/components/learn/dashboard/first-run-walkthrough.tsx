"use client";

import { Children, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  Cloud,
  Code2,
  Compass,
  GraduationCap,
  HeartPulse,
  HelpCircle,
  Loader2,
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
import { Logo } from "@/components/brand/logo";
import { Dot, type DotMood } from "@/components/brand/dot";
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

const OCCUPATION_CHIP: Record<FirstRunOccupation, string> = {
  STUDENT: "Student",
  WORKING: "Working",
  JOB_SEEKING: "Job seeking",
  OWN_BUSINESS: "Own business",
};

const FIELD_CHIP: Record<FirstRunField, string> = {
  SOFTWARE: "Software & IT",
  BUSINESS: "Business",
  DESIGN: "Design",
  EDUCATION: "Teaching",
  HEALTH: "Health",
  OTHER: "Other field",
};

type Step = "occupation" | "field" | "lookingFor" | "level";

/** How long a tapped card stays highlighted before the next question comes in. */
const ADVANCE_MS = 220;

/**
 * First visit: tap-only questions about the learner in a clean Edorax modal.
 * The last tap saves the answers and opens the ranked courses page.
 */
export function FirstRunWalkthrough({
  name,
  courses,
  onSkip,
  onCompleteHref,
}: {
  name: string;
  courses: CatalogCourseSummary[];
  /** Optional override for local preview without hitting the API. */
  onSkip?: () => void;
  /** Optional override for local preview instead of calling saveFirstRun. */
  onCompleteHref?: (href: string) => void;
}) {
  const router = useRouter();
  const [occupation, setOccupation] = useState<FirstRunOccupation | null>(null);
  const [field, setField] = useState<FirstRunField | null>(null);
  const [lookingFor, setLookingFor] = useState<CourseCategory | null | undefined>(undefined);
  const [step, setStep] = useState<Step>("occupation");
  const [picked, setPicked] = useState<string | null>(null);
  const [leaving, startLeaving] = useTransition();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const timerRef = useRef<number | null>(null);
  const firstName = name.split(" ")[0] || name;

  const areas = useMemo(() => lookingForOrder(courses, field), [courses, field]);
  const steps = useMemo<Step[]>(
    () => (areas.length > 1 ? ["occupation", "field", "lookingFor", "level"] : ["occupation", "field", "level"]),
    [areas.length]
  );
  const questionIndex = steps.indexOf(step);
  const progressPercent = Math.round(((questionIndex + (leaving ? 1 : 0.35)) / steps.length) * 100);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (dialog?.open) dialog.close();
    };
  }, []);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  const jumpTo = useCallback((target: Step) => {
    if (leaving) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setPicked(null);
    setStep(target);
  }, [leaving]);

  const go = useCallback(
    (offset: 1 | -1) => {
      const at = steps.indexOf(step);
      setPicked(null);
      setStep(steps[Math.max(0, Math.min(steps.length - 1, at + offset))]!);
    },
    [step, steps]
  );

  /** A tap answers and moves on by itself: no Next button. */
  const tap = useCallback(
    <T,>(key: string, value: T, save: (value: T) => void) => {
      if (picked || leaving) return;
      setPicked(key);
      save(value);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        go(1);
      }, ADVANCE_MS);
    },
    [go, leaving, picked]
  );

  const close = useCallback(() => {
    if (leaving) return;
    if (onSkip) {
      onSkip();
      return;
    }
    startLeaving(async () => {
      await saveFirstRun({ skipped: true });
      router.refresh();
    });
  }, [leaving, onSkip, router]);

  /** The last answer: save everything and open the courses page picked from the answers. */
  const finish = useCallback(
    (chosenLevel: FirstRunLevel) => {
      if (!occupation || !field || leaving) return;
      setPicked(chosenLevel);
      const chosenArea = lookingFor ?? (areas.length === 1 ? areas[0]! : null);
      const answers = { occupation, field, lookingFor: chosenArea, level: chosenLevel };
      const area = chosenArea ?? suggestedArea(field, areas);
      const areaParam = COURSE_CATEGORY_INFO.find((info) => info.value === area)?.param ?? null;
      const href = welcomeHref(answers, areaParam);
      if (onCompleteHref) {
        onCompleteHref(href);
        return;
      }
      startLeaving(async () => {
        await saveFirstRun(answers);
        router.push(href);
      });
    },
    [areas, field, leaving, lookingFor, occupation, onCompleteHref, router]
  );

  const popular = suggestedArea(field, areas);

  // Number keys (1-6) pick the matching option; Backspace returns to the previous step.
  const currentActions = useMemo<Array<() => void>>(() => {
    if (step === "occupation") {
      return OCCUPATION_OPTIONS.map((option) => () => tap(option.value, option.value, setOccupation));
    }
    if (step === "field") {
      return FIELD_OPTIONS.map((option) => () => tap(option.value, option.value, setField));
    }
    if (step === "lookingFor") {
      return [
        ...areas.map((area) => () => tap(area, area, setLookingFor)),
        () => tap("unsure", null, setLookingFor),
      ];
    }
    return LEVEL_OPTIONS.map((option) => () => finish(option.value));
  }, [areas, finish, step, tap]);

  function handleKeyDown(event: React.KeyboardEvent<HTMLDialogElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey || leaving) return;
    if (event.key === "Backspace" && questionIndex > 0) {
      event.preventDefault();
      go(-1);
      return;
    }
    const digit = Number(event.key);
    if (Number.isInteger(digit) && digit >= 1 && digit <= currentActions.length) {
      event.preventDefault();
      currentActions[digit - 1]?.();
    }
  }

  const mood: DotMood = leaving || step === "level" ? "cheer" : step === "lookingFor" ? "think" : "wave";

  const trail: Array<{ step: Step; label: string }> = [];
  if (occupation && questionIndex > steps.indexOf("occupation")) {
    trail.push({ step: "occupation", label: OCCUPATION_CHIP[occupation] });
  }
  if (field && questionIndex > steps.indexOf("field")) {
    trail.push({ step: "field", label: FIELD_CHIP[field] });
  }
  if (lookingFor !== undefined && steps.includes("lookingFor") && questionIndex > steps.indexOf("lookingFor")) {
    const label = lookingFor
      ? (COURSE_CATEGORY_INFO.find((info) => info.value === lookingFor)?.label ?? "Picked area")
      : "Pick for me";
    trail.push({ step: "lookingFor", label });
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="first-run-heading"
      onKeyDown={handleKeyDown}
      onCancel={(event) => {
        // Escape closes it the same way as Skip/Close: never shown again.
        event.preventDefault();
        close();
      }}
      className="fixed inset-0 z-50 m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-[42rem] overflow-y-auto rounded-xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-[#0A0F2C]/65 backdrop:backdrop-blur-[2px] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-[0.98] motion-safe:duration-200"
    >
      {/* Top Cobalt progress bar */}
      <div className="h-1 w-full bg-border" aria-hidden>
        <div
          className="h-full bg-primary transition-[width] duration-300 ease-out"
          style={{ width: `${Math.min(100, progressPercent)}%` }}
        />
      </div>

      {/* Header bar */}
      <div className="flex items-center justify-between gap-3 border-b border-border/80 px-5 py-3.5 sm:px-7">
        <div className="flex items-center gap-3">
          <Logo size="sm" />
          <span className="h-4 w-px bg-border" aria-hidden />
          <span className="font-mono text-xs font-medium tabular-nums text-muted-foreground">
            Step {questionIndex + 1} of {steps.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={close}
            disabled={leaving}
            className="rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50"
          >
            Skip for now
          </button>
          <button
            type="button"
            onClick={close}
            disabled={leaving}
            aria-label="Close walkthrough"
            className="grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      {/* Main question body */}
      <div className="px-5 py-6 sm:px-7 sm:py-7">
        {trail.length > 0 ? (
          <div className="mb-5 flex flex-wrap items-center gap-1.5" aria-label="Your answers so far">
            {trail.map((item) => (
              <button
                key={item.step}
                type="button"
                onClick={() => jumpTo(item.step)}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary hover:bg-secondary"
              >
                <Check className="size-3 text-primary" aria-hidden />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        ) : null}

        <div
          key={step}
          className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1.5 motion-safe:duration-200 motion-safe:ease-out"
        >
          {step === "occupation" ? (
            <>
              <QuestionHeader
                mood={mood}
                eyebrow={`Welcome, ${firstName}`}
                title="What do you do right now?"
                subtitle={`${steps.length} quick taps and we will pick the right first course for you.`}
                refEl={headingRef}
              />
              <Choices>
                {OCCUPATION_OPTIONS.map((option, index) => (
                  <ChoiceCard
                    key={option.value}
                    shortcut={index + 1}
                    icon={OCCUPATION_ICONS[option.value]}
                    label={option.label}
                    hint={option.hint}
                    selected={picked === option.value}
                    disabled={leaving}
                    onClick={() => tap(option.value, option.value, setOccupation)}
                  />
                ))}
              </Choices>
            </>
          ) : null}

          {step === "field" ? (
            <>
              <QuestionHeader
                mood={mood}
                eyebrow="Your background"
                title={occupation === "STUDENT" ? "What do you study?" : "What field are you in?"}
                subtitle="We use this to highlight courses and examples that fit your world."
                refEl={headingRef}
              />
              <Choices>
                {FIELD_OPTIONS.map((option, index) => (
                  <ChoiceCard
                    key={option.value}
                    shortcut={index + 1}
                    icon={FIELD_ICONS[option.value]}
                    label={option.label}
                    selected={picked === option.value}
                    disabled={leaving}
                    onClick={() => tap(option.value, option.value, setField)}
                  />
                ))}
              </Choices>
            </>
          ) : null}

          {step === "lookingFor" ? (
            <>
              <QuestionHeader
                mood={mood}
                eyebrow="Your focus"
                title="What are you looking to learn?"
                subtitle="Pick the track that sounds most useful to you right now."
                refEl={headingRef}
              />
              <Choices>
                {areas.map((area, index) => (
                  <ChoiceCard
                    key={area}
                    shortcut={index + 1}
                    icon={AREA_ICONS[area]}
                    label={LOOKING_FOR_TEXT[area].label}
                    hint={LOOKING_FOR_TEXT[area].hint}
                    badge={area === popular ? "Fits your field" : undefined}
                    selected={picked === area}
                    disabled={leaving}
                    onClick={() => tap(area, area, setLookingFor)}
                  />
                ))}
                <ChoiceCard
                  shortcut={areas.length + 1}
                  icon={HelpCircle}
                  label="Not sure yet"
                  hint="Pick the best match from my field"
                  selected={picked === "unsure"}
                  disabled={leaving}
                  onClick={() => tap("unsure", null, setLookingFor)}
                />
              </Choices>
            </>
          ) : null}

          {step === "level" ? (
            <>
              <QuestionHeader
                mood={mood}
                eyebrow="Final step"
                title="How much do you know already?"
                subtitle="We will start you at the right level so you are neither lost nor bored."
                refEl={headingRef}
              />
              <Choices>
                {LEVEL_OPTIONS.map((option, index) => (
                  <ChoiceCard
                    key={option.value}
                    shortcut={index + 1}
                    icon={LEVEL_ICONS[option.value]}
                    label={option.label}
                    hint={option.hint}
                    selected={picked === option.value}
                    disabled={leaving}
                    onClick={() => finish(option.value)}
                  />
                ))}
              </Choices>
              {leaving ? (
                <div
                  role="status"
                  className="mt-5 flex items-center justify-center gap-2.5 rounded-lg border border-primary/25 bg-secondary/70 px-4 py-3 text-sm font-medium text-foreground"
                >
                  <Loader2 className="size-4 animate-spin text-primary" aria-hidden />
                  <span>Picking your best starting courses...</span>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      {/* Footer bar */}
      <div className="flex items-center justify-between gap-3 border-t border-border/80 bg-background/70 px-5 py-3.5 sm:px-7">
        <div className="flex items-center gap-2">
          {questionIndex > 0 ? (
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={leaving}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50"
            >
              <ArrowLeft className="size-3.5" aria-hidden />
              Back
            </button>
          ) : (
            <p className="text-xs text-muted-foreground">
              No typing needed · tap an answer or press <span className="font-mono font-semibold text-foreground">1–{currentActions.length}</span>
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5" aria-hidden>
          {steps.map((item, index) => (
            <span
              key={item}
              className={cn(
                "h-1.5 rounded-full transition-all duration-300",
                index === questionIndex
                  ? "w-6 bg-primary"
                  : index < questionIndex
                    ? "w-2 bg-primary/50"
                    : "w-2 bg-border"
              )}
            />
          ))}
        </div>
      </div>
    </dialog>
  );
}

function QuestionHeader({
  mood,
  eyebrow,
  title,
  subtitle,
  refEl,
}: {
  mood: DotMood;
  eyebrow: string;
  title: string;
  subtitle: string;
  refEl: React.RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <div className="flex items-start gap-3.5 sm:gap-4">
      <div className="shrink-0 pt-0.5">
        <Dot mood={mood} size={46} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-primary">{eyebrow}</p>
        <h1
          id="first-run-heading"
          ref={refEl}
          tabIndex={-1}
          className="mt-1 font-heading text-xl font-bold leading-snug tracking-tight text-foreground outline-none sm:text-[24px]"
        >
          {title}
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>
      </div>
    </div>
  );
}

function Choices({ children }: { children: React.ReactNode }) {
  // Even counts lay out cleanly in 2 columns; odd counts stack with generous width.
  const columns = Children.count(children) % 2 === 0 ? "sm:grid-cols-2" : "";
  return <div className={cn("mt-6 grid gap-3", columns)}>{children}</div>;
}

function ChoiceCard({
  shortcut,
  icon: Icon,
  label,
  hint,
  badge,
  selected,
  disabled,
  onClick,
}: {
  shortcut: number;
  icon: LucideIcon;
  label: string;
  hint?: string;
  badge?: string;
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        "group relative flex min-h-[4.25rem] w-full items-center gap-3.5 rounded-lg border bg-background/60 p-4 text-left outline-none transition-all duration-150 motion-reduce:transition-none",
        "border-border hover:border-primary hover:bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-yellow",
        selected && "border-primary bg-secondary ring-1 ring-primary",
        disabled && !selected && "opacity-60"
      )}
    >
      <span
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-md bg-secondary text-primary transition-colors duration-150 group-hover:bg-primary group-hover:text-primary-foreground motion-reduce:transition-none",
          selected && "bg-primary text-primary-foreground"
        )}
      >
        {selected ? <Check className="size-5" aria-hidden /> : <Icon className="size-5" aria-hidden />}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[15px] font-semibold leading-snug text-foreground">{label}</span>
          {badge ? (
            <span className="inline-block rounded-sm bg-[#FFC933] px-1.5 py-0.5 text-[11px] font-bold leading-none text-[#0A0F2C]">
              {badge}
            </span>
          ) : null}
        </span>
        {hint ? <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{hint}</span> : null}
      </span>

      <span className="relative grid size-6 shrink-0 place-items-center">
        <span
          aria-hidden
          className={cn(
            "hidden font-mono text-[11px] font-medium text-muted-foreground/60 transition-opacity duration-150 sm:inline",
            selected ? "opacity-0" : "group-hover:opacity-0"
          )}
        >
          {shortcut}
        </span>
        <ArrowRight
          aria-hidden
          className={cn(
            "absolute size-4 text-primary transition-all duration-150 motion-reduce:transition-none",
            selected
              ? "translate-x-0 opacity-100"
              : "-translate-x-1 opacity-0 group-hover:translate-x-0 group-hover:opacity-100"
          )}
        />
      </span>
    </button>
  );
}
