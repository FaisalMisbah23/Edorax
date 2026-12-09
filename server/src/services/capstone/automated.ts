import { automatedSpecs, stopsRun, type AutomatedCheckSpec, type RubricPack } from "../../shared/blocks/capstone-check/schema.js";
import { blocksGrade, type AutomatedCheckResult } from "../../shared/blocks/capstone-check/report.js";
import { parseRepoUrl, type CapstoneRepoSource, type RepoRef, type RepoTag, type RepoTreeEntry } from "./github.js";
import type { PublicPage } from "./safe-fetch.js";

// Deterministic checks that run before (and instead of, when a hard gate fails) the
// model. Every message is one sentence the learner can act on.

/** Glob with `**`, `*` and `?`, matched against a full repo path. */
export function globToRegExp(glob: string): RegExp {
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const char = glob[i]!;
    if (char === "*") {
      if (glob[i + 1] === "*") {
        const slash = glob[i + 2] === "/";
        out += slash ? "(?:.*/)?" : ".*";
        i += slash ? 2 : 1;
      } else out += "[^/]*";
    } else if (char === "?") out += "[^/]";
    else out += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
}

export function matchesAny(path: string, globs: string[]): boolean {
  return globs.some((glob) => globToRegExp(glob).test(path));
}

export type RepoFacts = {
  ref: RepoRef;
  defaultBranch: string;
  /** The newest commit of the default branch. */
  headSha: string;
  /** The commit being graded: the release tag's commit when the pack grades a tag, else headSha. */
  commitSha: string;
  /** The release tag the submission is graded on, when the pack has one and it is on GitHub. */
  releaseTag: RepoTag | null;
  tree: RepoTreeEntry[];
  treeTruncated: boolean;
};

export type AutomatedRun = {
  results: AutomatedCheckResult[];
  repo: RepoFacts | null;
  /** Live page text for the grader, when the pack asked for a live URL and it answered. */
  livePage: { url: string; text: string } | null;
  /** True when a hard gate failed, so the model must not be called. */
  stopped: boolean;
};

export type AutomatedDeps = {
  source: CapstoneRepoSource;
  fetchPage: (url: string) => Promise<PublicPage>;
};

function siteUrl(base: string, path: string | undefined): string {
  if (!path) return base;
  return new URL(path, base.endsWith("/") ? base : `${base}/`).toString();
}

function pageText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 8_000);
}

const MATCH_MAX_BYTES = 200_000;

/** Line endings and a trailing newline never count as a change. */
export function normaliseText(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\s+$/, "");
}

/** https://github.com/owner/repo@ref, as used by files_match. */
export function parseTemplateRef(value: string): { ref: RepoRef; at: string } | null {
  const at = value.lastIndexOf("@");
  if (at < 0) return null;
  const ref = parseRepoUrl(value.slice(0, at));
  return ref ? { ref, at: value.slice(at + 1) } : null;
}

/** A tag matching the pattern, preferring one on the given commit when several match. */
function tagMatches(tags: RepoTag[], pattern: string, commitSha: string): RepoTag | null {
  const regex = globToRegExp(pattern);
  const matching = tags.filter((tag) => regex.test(tag.name));
  return matching.find((tag) => tag.sha === commitSha) ?? matching[0] ?? null;
}

const short = (sha: string) => sha.slice(0, 7);

export async function runAutomatedChecks(
  pack: RubricPack,
  submission: { ref: RepoRef; liveUrl: string | null },
  deps: AutomatedDeps
): Promise<AutomatedRun> {
  const specs = automatedSpecs(pack);
  const results = new Map<string, AutomatedCheckResult>();
  const skip = (spec: AutomatedCheckSpec, message: string) =>
    results.set(spec.id, { id: spec.id, check: spec.check, status: "skipped", message, blocking: stopsRun(spec) });
  const set = (spec: AutomatedCheckSpec, status: AutomatedCheckResult["status"], message: string) =>
    results.set(spec.id, { id: spec.id, check: spec.check, status, message, blocking: stopsRun(spec) });

  // The repo's tags, read once: the tag checks need them, and so do the graded commit and the CI
  // check of a pack that has a tag (a check uses about five GitHub API calls, and the limit is 60 an hour).
  const tagSpecs = specs.flatMap((spec) => (spec.check === "tag" ? [spec] : []));
  const tagPatterns = tagSpecs.map((spec) => spec.pattern);
  let tagList: Promise<RepoTag[]> | null = null;
  const repoTags = (ref: RepoRef) => (tagList ??= deps.source.tags(ref));
  // The tag the learner submits on: the first tag check that grades its tag (the default). The
  // tag is the submission, so the commit it points at is the one graded. A course that keeps
  // several capstones in one repo (Level 1) can then check an earlier capstone after later work
  // has changed the code, and the tag's own CI run is about exactly the code being graded.
  const submitSpec = tagSpecs.find((spec) => spec.gradeAt !== "branch") ?? null;

  // 1. The repo itself. Nothing else can run without it.
  const repoSpec = specs.find((spec) => spec.check === "repo_public")!;
  const repo = await deps.source.repo(submission.ref);
  let facts: RepoFacts | null = null;
  if (!repo || repo.isPrivate) {
    set(repoSpec, "fail", "We could not open this repo. Check the link and make the repo public.");
  } else {
    const releaseTag = submitSpec ? tagMatches(await repoTags(submission.ref), submitSpec.pattern, repo.headSha) : null;
    const commitSha = releaseTag?.sha ?? repo.headSha;
    const tree = await deps.source.tree(submission.ref, commitSha);
    facts = { ref: submission.ref, defaultBranch: repo.defaultBranch, headSha: repo.headSha, commitSha, releaseTag, tree: tree.entries, treeTruncated: tree.truncated };
    set(
      repoSpec,
      "pass",
      releaseTag
        ? `Found the repo. Checking the commit your ${releaseTag.name} tag points at (${short(commitSha)}).`
        : `Found the repo. Checking the latest commit on ${repo.defaultBranch}.`
    );
  }

  // 2. Live site, fetched once and shared by every live check.
  const liveSpecs = specs.filter((spec) => spec.check === "live_ok" || spec.check === "live_contains");
  const pages = new Map<string, PublicPage>();
  const page = async (path: string | undefined) => {
    const url = siteUrl(submission.liveUrl!, path);
    if (!pages.has(url)) pages.set(url, await deps.fetchPage(url));
    return pages.get(url)!;
  };

  for (const spec of specs) {
    if (spec.check === "repo_public") continue;
    if (spec.check === "live_ok" || spec.check === "live_contains") {
      if (!submission.liveUrl) {
        if (pack.submission.liveUrl === "required") set(spec, "fail", "Add the live link to your submission.");
        else skip(spec, "No live link was given.");
        continue;
      }
      const result = await page(spec.path);
      if (!result.ok) {
        set(spec, "fail", result.error ? `The live site did not load: ${result.error}` : `The live site answered with status ${result.status}.`);
        continue;
      }
      if (spec.check === "live_ok") set(spec, "pass", `The live site loads (status ${result.status}).`);
      else if (result.body.includes(spec.text)) set(spec, "pass", `The live page contains "${spec.text}".`);
      else set(spec, "fail", `The live page does not contain "${spec.text}" yet.`);
      continue;
    }
    if (!facts) {
      skip(spec, "Skipped because the repo could not be opened.");
      continue;
    }
    if (spec.check === "ci_green") {
      // Runs that another capstone's tag started on this commit do not count for this capstone.
      const others = tagPatterns.length
        ? (await repoTags(facts.ref)).map((tag) => tag.name).filter((name) => name !== facts!.defaultBranch && !matchesAny(name, tagPatterns))
        : [];
      // A capstone graded on its tag passes on the runs that tag started: a course workflow may run
      // the capstone's own checks only on a tag push, so a green branch run on the same commit says
      // nothing about them.
      const tag = facts.releaseTag;
      const ci = await deps.source.ci(facts.ref, facts.commitSha, others, tag?.name);
      const where = tag ? `the ${tag.name} tag` : "the latest commit";
      if (ci.state === "success") set(spec, "pass", `GitHub Actions passed on ${where} (${ci.runs} workflow${ci.runs === 1 ? "" : "s"}).`);
      else if (ci.state === "pending") set(spec, "pending", `GitHub Actions is still running on ${where} (${ci.running.join(", ")}). Check again when it finishes.`);
      else if (ci.state === "failure") set(spec, "fail", `GitHub Actions failed on ${where}: ${ci.failed.join(", ")}. Fix the build and tests, push, then check again.`);
      else if (tag) {
        // Pushing the same tag again starts nothing, so the steps make a new tag on the same commit.
        set(
          spec,
          "fail",
          `No GitHub Actions run was started by the ${tag.name} tag on commit ${short(tag.sha)}. If none appears in the Actions tab within a minute, ` +
            `make the tag again on that commit and push it: git tag -a -f ${tag.name} -m "${tag.name}" ${short(tag.sha)}, then git push -f origin ${tag.name}. Wait for the run to go green, then check again.`
        );
      } else set(spec, "fail", "No GitHub Actions run was found for the latest commit. Add the CI workflow from the template and push.");
    } else if (spec.check === "tag") {
      const found = spec === submitSpec ? facts.releaseTag : tagMatches(await repoTags(facts.ref), spec.pattern, facts.headSha);
      const branch = facts.defaultBranch;
      if (!found) {
        set(spec, "fail", `No tag matching ${spec.pattern} is on GitHub yet, so the check stops here. Make it with git tag -a, push it, then check again.`);
      } else if (spec !== submitSpec || found.sha === facts.headSha) {
        set(spec, "pass", spec === submitSpec ? `Found the tag ${found.name} on your latest commit.` : `Found the tag ${found.name}.`);
      } else {
        // Graded as tagged, but say so: a learner who fixed something and forgot to move the tag
        // would otherwise not know why the fix is not in the report.
        set(
          spec,
          "pass",
          `Found the tag ${found.name} on commit ${short(found.sha)}, which is not your latest commit on ${branch} (${short(facts.headSha)}). ` +
            `This check grades the tagged commit. If you changed your work since, move the tag: git tag -a -f ${found.name} -m "${found.name}", then git push -f origin ${found.name}, wait for its run to go green, and check again.`
        );
      }
    } else if (spec.check === "files") {
      // A path ending in "/" names a folder: it is there when any file sits inside it. The tree lists
      // files only, so "predictions/" as a glob matched nothing and failed for every learner.
      const present = (pattern: string) =>
        pattern.endsWith("/") ? facts!.tree.some((entry) => entry.path.startsWith(pattern)) : facts!.tree.some((entry) => globToRegExp(pattern).test(entry.path));
      const missing = spec.paths.filter((pattern) => !present(pattern));
      if (missing.length === 0) set(spec, "pass", "All the required files are in the repo.");
      else set(spec, "fail", `Missing from the repo: ${missing.join(", ")}.`);
    } else if (spec.check === "files_match") {
      const template = parseTemplateRef(spec.against)!;
      const changed: string[] = [];
      for (const path of spec.paths) {
        const [learner, course] = await Promise.all([
          deps.source.file(facts.ref, facts.commitSha, path, MATCH_MAX_BYTES),
          deps.source.file(template.ref, template.at, path, MATCH_MAX_BYTES),
        ]);
        if (course === null) throw new Error(`files_match: ${path} is missing from ${spec.against}`);
        if (learner === null || normaliseText(learner) !== normaliseText(course)) changed.push(path);
      }
      if (changed.length === 0) set(spec, "pass", "The course-owned files match the template.");
      else set(spec, "fail", `A course file was changed or removed: ${changed.join(", ")}. Restore it from the template, commit and push.`);
    } else if (spec.check === "file_contains") {
      const text = await deps.source.file(facts.ref, facts.commitSha, spec.path, MATCH_MAX_BYTES);
      if (text === null) set(spec, "fail", `${spec.path} is missing from the repo.`);
      else if (normaliseText(text).includes(normaliseText(spec.text))) set(spec, "pass", `${spec.path} has the expected line.`);
      else set(spec, "fail", `${spec.path} does not contain the line the course expects: ${spec.text}`);
    } else if (spec.check === "check_run") {
      const run = await deps.source.checkRun(facts.ref, facts.commitSha, spec.name);
      if (run.state === "success") set(spec, "pass", `The "${spec.name}" check passed on the latest commit.`);
      else if (run.state === "pending") set(spec, "pending", `The "${spec.name}" check is still running. Check again when it finishes.`);
      else if (run.state === "failure") set(spec, "fail", `The "${spec.name}" check did not pass (${run.conclusion}). Open the Actions tab to see why.`);
      else set(spec, "fail", `The "${spec.name}" check did not run on the latest commit.`);
    }
  }

  const ordered = specs.map((spec) => results.get(spec.id)!);
  const stopped = ordered.some(blocksGrade);
  const live = liveSpecs.length ? [...pages.values()].find((result) => result.ok) : undefined;
  return {
    results: ordered,
    repo: facts,
    livePage: live?.ok ? { url: live.finalUrl, text: pageText(live.body) } : null,
    stopped,
  };
}
