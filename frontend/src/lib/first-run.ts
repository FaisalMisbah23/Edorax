import type { CatalogCourseSummary } from "@/shared/api/catalog";
import { FIRST_RUN_FIELDS, FIRST_RUN_LEVELS, FIRST_RUN_OCCUPATIONS, type FirstRunField, type FirstRunLevel, type FirstRunOccupation } from "@/shared/api/learner";
import type { CourseCategory } from "@/shared/domain/enums";
import { difficultyRank } from "@/lib/learner-onboarding";

// First visit: four taps (what you do, your field, what you are looking for, how much you know),
// then one course picked from those answers. Every answer changes the result.

export const OCCUPATION_OPTIONS: ReadonlyArray<{ value: FirstRunOccupation; label: string; hint: string }> = [
  { value: "STUDENT", label: "I am a student", hint: "At school, college or a course" },
  { value: "WORKING", label: "I have a job", hint: "Full time or part time" },
  { value: "JOB_SEEKING", label: "I am looking for a job", hint: "Or changing careers" },
  { value: "OWN_BUSINESS", label: "I run my own business", hint: "Or I freelance" },
];

export const FIELD_OPTIONS: ReadonlyArray<{ value: FirstRunField; label: string; area: CourseCategory | null }> = [
  { value: "SOFTWARE", label: "Software, IT or data", area: "TECH" },
  { value: "BUSINESS", label: "Business, sales or marketing", area: "SOFT_SKILLS" },
  { value: "DESIGN", label: "Design or media", area: "TECH" },
  { value: "EDUCATION", label: "Teaching or training", area: "SOFT_SKILLS" },
  { value: "HEALTH", label: "Health or care", area: "SOFT_SKILLS" },
  { value: "OTHER", label: "Something else", area: null },
];

/** What each area offers, in the learner's words. */
export const LOOKING_FOR_TEXT: Record<CourseCategory, { label: string; hint: string }> = {
  TECH: { label: "Build websites and software", hint: "Code, step by step" },
  CLOUD_DEVOPS: { label: "Run apps on servers and the cloud", hint: "Networks, servers, deploys" },
  SOFT_SKILLS: { label: "Work better with people", hint: "Communicate, lead, decide" },
};

export const LEVEL_OPTIONS: ReadonlyArray<{ value: FirstRunLevel; label: string; hint: string }> = [
  { value: "NEW", label: "I am new to it", hint: "Start from the first step" },
  { value: "SOME", label: "I know a little", hint: "I have tried the basics" },
  { value: "WORK", label: "I use it already", hint: "Skip what I know" },
];

/** The area that suits a field, if we have courses in it. */
export function suggestedArea(field: FirstRunField | null, areas: readonly CourseCategory[]): CourseCategory | null {
  const area = FIELD_OPTIONS.find((option) => option.value === field)?.area ?? null;
  return area && areas.includes(area) ? area : null;
}

/** Areas that have at least one course, with the one that suits the learner's field first. */
export function lookingForOrder(courses: readonly CatalogCourseSummary[], field: FirstRunField | null): CourseCategory[] {
  const areas = (Object.keys(LOOKING_FOR_TEXT) as CourseCategory[]).filter((area) => courses.some((course) => course.category === area));
  const first = suggestedArea(field, areas);
  return first ? [first, ...areas.filter((area) => area !== first)] : areas;
}

function levelFit(difficulty: string | null, level: FirstRunLevel): number {
  const rank = difficultyRank(difficulty);
  if (level === "NEW") return rank;
  if (level === "SOME") return Math.abs(rank - 0.5);
  return 2 - rank;
}

export type FirstRunPick = {
  occupation: FirstRunOccupation;
  field: FirstRunField;
  lookingFor: CourseCategory | null;
  level: FirstRunLevel;
};

/**
 * The course to start with and two others. The area comes from what they are looking for (or
 * their field when they are not sure). Free courses come first, then the fit for their level.
 * Students and job seekers get courses that end in a project first: something to show.
 */
export function recommendCourses(
  courses: readonly CatalogCourseSummary[],
  answers: FirstRunPick
): { main: CatalogCourseSummary | null; others: CatalogCourseSummary[]; ranked: CatalogCourseSummary[]; area: CourseCategory | null } {
  const unique = courses.filter((course, index) => courses.findIndex((other) => other.title === course.title) === index);
  const areas = [...new Set(unique.map((course) => course.category))];
  const area = answers.lookingFor ?? suggestedArea(answers.field, areas);
  const inArea = area ? unique.filter((course) => course.category === area) : [];
  const pool = inArea.length ? inArea : unique;
  const wantsProject = answers.occupation === "STUDENT" || answers.occupation === "JOB_SEEKING";
  const sorted = [...pool].sort((a, b) => {
    const free = Number(a.pricingType !== "FREE") - Number(b.pricingType !== "FREE");
    if (free) return free;
    const fit = levelFit(a.difficulty, answers.level) - levelFit(b.difficulty, answers.level);
    if (fit) return fit;
    if (wantsProject) {
      const project = Number(!a.projectGoal) - Number(!b.projectGoal);
      if (project) return project;
    }
    const rating = (b.ratingAverage ?? 0) - (a.ratingAverage ?? 0);
    if (rating) return rating;
    const reviews = b.ratingCount - a.ratingCount;
    if (reviews) return reviews;
    // A fuller course is a better first step than a one-lesson demo.
    const size = b.chapterCount - a.chapterCount;
    if (size) return size;
    return a.title.localeCompare(b.title);
  });
  return { main: sorted[0] ?? null, others: sorted.slice(1, 3), ranked: sorted, area: inArea.length ? area : null };
}

const OCCUPATION_REASON: Record<FirstRunOccupation, string> = {
  STUDENT: "you are a student",
  WORKING: "you have a job",
  JOB_SEEKING: "you are looking for a job",
  OWN_BUSINESS: "you run your own business",
};

const LEVEL_REASON: Record<FirstRunLevel, string> = {
  NEW: "new to it",
  SOME: "know a little",
  WORK: "use it already",
};

/** One sentence that shows the learner how their answers chose the course. */
export function recommendationReason(answers: FirstRunPick, areaLabel: string | null, endsInProject: boolean): string {
  const who = OCCUPATION_REASON[answers.occupation];
  const level = LEVEL_REASON[answers.level];
  const project = endsInProject && (answers.occupation === "STUDENT" || answers.occupation === "JOB_SEEKING") ? " It ends with a project you can show." : "";
  if (!areaLabel) return `Because ${who} and you are ${level}, this is a good place to start.${project}`;
  return `Because ${who}, you picked ${areaLabel} and you are ${level}.${project}`;
}

/**
 * The courses page link the questions end on. `welcome=1` turns on the clean first-visit view;
 * the answers ride along so that page can rank courses the same way. Nothing personal is in it.
 */
export function welcomeHref(answers: FirstRunPick, areaParam: string | null): string {
  const params = new URLSearchParams({ welcome: "1", occupation: answers.occupation, field: answers.field, level: answers.level });
  if (areaParam) params.set("category", areaParam);
  return `/catalog?${params.toString()}`;
}

/** Read the answers back from the courses page link. Unknown values fall back to safe defaults. */
export function parseWelcome(
  params: { occupation?: string; field?: string; level?: string },
  lookingFor: CourseCategory | null
): FirstRunPick {
  const pick = <T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T =>
    allowed.includes(value as T) ? (value as T) : fallback;
  return {
    occupation: pick(params.occupation, FIRST_RUN_OCCUPATIONS, "WORKING"),
    field: pick(params.field, FIRST_RUN_FIELDS, "OTHER"),
    level: pick(params.level, FIRST_RUN_LEVELS, "NEW"),
    lookingFor,
  };
}

/** Where the start button goes: free courses enroll and open lesson 1; paid ones show the course. */
export function startHref(course: CatalogCourseSummary): string {
  return course.pricingType === "FREE" ? `/enroll/${course.slug}` : `/catalog/${course.slug}`;
}
