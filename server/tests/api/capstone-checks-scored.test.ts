import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { createSession } from "../../src/services/auth/session.js";
import { prisma } from "../../src/db/prisma.js";
import { env } from "../../src/config/env.js";
import { parseRubricPack } from "../../src/services/capstone/pack-loader.js";
import { sendCapstoneToMentor, startCapstoneCheck } from "../../src/services/capstone/service.js";
import { recomputeReport, type GraderModel } from "../../src/services/capstone/grade.js";
import type { CapstoneRepoSource } from "../../src/services/capstone/github.js";
import { RubricPackSchema } from "../../src/shared/blocks/capstone-check/schema.js";
import type { AutomatedCheckResult } from "../../src/shared/blocks/capstone-check/report.js";
import { createCourseFixture } from "../helpers/fixtures.js";

// The Level 1 capstone 4 case (December 2026): every automated check passed, the model still gave
// "the capstone checks pass on the tag" a 0 because it "could not see" the tag's run, and the learner
// sat at 40% for days. Pressing Check again reused that saved grade, and a mentor's approval did not
// open the certificate. These tests pin the three fixes.

const here = path.dirname(fileURLToPath(import.meta.url));
const sample = parseRubricPack(fs.readFileSync(path.join(here, "../fixtures/capstone/sample-pack/rubric.yaml"), "utf8"), "rubric.yaml");
const checksCriterion = {
  id: "checks-pass",
  title: "The capstone checks pass on the tag",
  weight: 50,
  required: true,
  gate: ["tag", "ci_green"],
  scoredBy: "checks" as const,
  lookFor: "The capstone workflow run on the capstone-4 tag is green.",
  levels: { 0: "The run is red, missing or not on the capstone-4 tag.", 4: "The run on the capstone-4 tag is green." },
};
const rubric = RubricPackSchema.parse({
  ...sample,
  submission: { repo: "required", liveUrl: "none" },
  automated: [{ check: "repo_public" }, { check: "tag", pattern: "capstone-4" }, { check: "ci_green" }, { check: "files", paths: ["README.md"] }],
  criteria: [checksCriterion, ...sample.criteria.map((criterion) => ({ ...criterion, gate: [] }))],
});

const app = createApp();
let fx: Awaited<ReturnType<typeof createCourseFixture>>;
let blockId: string;
let mentorToken: string;

let headSha = "learnersha";
const source: CapstoneRepoSource = {
  repo: async () => ({ defaultBranch: "main", headSha, isPrivate: false }),
  tags: async () => [{ name: "capstone-4", sha: headSha }],
  tree: async () => ({ entries: [{ path: "README.md", size: 20 }, { path: "src/errand.js", size: 50 }], truncated: false }),
  file: async (_ref, _sha, filePath) => (filePath === "README.md" ? "# Errand tracker" : "export class Errand {}"),
  ci: async (_ref, _sha, _ignore, only) => (only === "capstone-4" ? { state: "success", runs: 1 } : { state: "none" }),
  checkRun: async () => ({ state: "success" }),
};

let graderCalls = 0;
let prompts: string[] = [];
const graderScoring = (scores: Record<string, number>): GraderModel => ({
  async grade(prompt) {
    graderCalls++;
    prompts.push(prompt.user);
    return {
      model: "claude-sonnet-5-5",
      inputTokens: 1000,
      outputTokens: 100,
      output: {
        summary: "One open question is whether the CI run on the capstone-4 tag is green.",
        criteria: Object.entries(scores).map(([id, score]) => ({ id, score, evidence: [], missing: [] })),
        whatIsLeft: [],
        qualityNotes: { strengths: [], improvements: [] },
        confidence: "medium",
      },
    };
  },
});
const fetchPage = async (url: string) => ({ ok: true, status: 200, finalUrl: url, body: "" });
const learnerUser = () => prisma.user.findUniqueOrThrow({ where: { id: fx.learner.id } }).then((u) => ({ ...u, testerEnabled: false }));
const authed = (req: request.Test, token: string | null = fx.learnerToken) => (token ? req.set("Authorization", `Bearer ${token}`) : req);
// Past the per-learner cooldown, keeping the order of the checks (the newest saved grade is reused).
const ageChecks = () => prisma.$executeRaw`UPDATE "CapstoneCheck" SET "createdAt" = "createdAt" - interval '10 minutes' WHERE "blockId" = ${blockId}`;
const body = { repoUrl: "https://github.com/me/errand-tracker" };

beforeAll(async () => {
  fx = await createCourseFixture();
  const block = await prisma.block.create({
    data: { id: `blk-capstone-checks-${fx.tag}`, chapterId: fx.chapterA.id, type: "CAPSTONE_CHECK", order: 9, required: true, config: { title: "Capstone 4", pack: "capstone/capstone-4.yaml", rubric } },
  });
  blockId = block.id;
  await prisma.course.update({ where: { id: fx.course.id }, data: { certificate: { title: "Level 1", code: "L1", skills: ["Classes"] } } });
  await prisma.enrollment.update({ where: { id: fx.enrollment.id }, data: { completedAt: new Date(), percentComplete: 100 } });
  mentorToken = (await createSession(fx.mentor.id, randomBytes(32).toString("hex"))).sessionToken;
  env.CAPSTONE_LEARNER_DAILY_LIMIT = 10;
});

afterAll(async () => {
  await prisma.certificate.deleteMany({ where: { courseId: fx.course.id } });
  await prisma.capstoneCheck.deleteMany({ where: { blockId } });
  await prisma.review.deleteMany({ where: { response: { blockId } } });
  await prisma.response.deleteMany({ where: { blockId } });
  await prisma.blockStats.deleteMany({ where: { blockId } });
  await prisma.xpEntry.deleteMany({ where: { userId: fx.learner.id } });
  await prisma.notification.deleteMany({ where: { userId: { in: [fx.learner.id, fx.mentor.id] } } });
  await prisma.block.deleteMany({ where: { id: blockId } });
  await fx.cleanup();
});

describe("a criterion scored by the automated checks", () => {
  it("regrades a saved grade that the new rules score differently, instead of reusing it", async () => {
    // A grade saved before the fix, for this very commit: the model's 0 on checks-pass.
    const automated: AutomatedCheckResult[] = [
      { id: "repo_public", check: "repo_public", status: "pass", message: "Found the repo. Checking the latest commit on main.", blocking: true },
      { id: "tag", check: "tag", status: "pass", message: "Found the tag capstone-4 on the latest commit of main.", blocking: true },
      { id: "ci_green", check: "ci_green", status: "pass", message: "GitHub Actions passed on the capstone-4 tag (1 workflow).", blocking: true },
      { id: "files", check: "files", status: "pass", message: "All the required files are in the repo.", blocking: false },
    ];
    const oldRules = { ...rubric, criteria: rubric.criteria.map((criterion) => ({ ...criterion, scoredBy: "model" as const })) };
    const stale = recomputeReport(oldRules, automated, {
      summary: "Unproven run on the tag.",
      criteria: [{ id: "checks-pass", score: 0, evidence: [], missing: [] }, { id: "proposal-links", score: 2, evidence: [], missing: [] }, { id: "readme", score: 2, evidence: [], missing: [] }, { id: "tests", score: 2, evidence: [], missing: [] }],
      whatIsLeft: [],
      qualityNotes: { strengths: [], improvements: [] },
      confidence: "medium",
      integrityFlags: [],
    });
    expect(stale.percent).toBe(67);
    await prisma.capstoneCheck.create({
      data: {
        blockId, userId: fx.learner.id, enrollmentId: fx.enrollment.id, attempt: 1, status: "DONE", repoUrl: body.repoUrl, commitSha: headSha,
        packId: rubric.pack, packVersion: rubric.version, automated, report: stale as never, percent: stale.percent, completed: false, aiCalled: true,
        createdAt: new Date(Date.now() - 600_000),
      },
    });

    const check = await startCapstoneCheck({ blockId, user: await learnerUser(), body }, { source, fetchPage, grader: graderScoring({ "checks-pass": 0, "proposal-links": 2, readme: 2, tests: 2 }), inline: true });
    expect(check.reused).toBe(false);
    expect(graderCalls).toBe(1);
    expect(check.report).toMatchObject({ percent: 100, completed: true });
    expect(check.report!.criteria[0]).toMatchObject({ id: "checks-pass", score: 4, met: true });
    // The model is no longer asked to grade it.
    expect(prompts[0]).not.toContain("- id: checks-pass");
  });

  it("reuses the new grade for the same commit", async () => {
    await ageChecks();
    const check = await startCapstoneCheck({ blockId, user: await learnerUser(), body }, { source, fetchPage, grader: graderScoring({}), inline: true });
    expect(check.reused).toBe(true);
    expect(graderCalls).toBe(1);
    expect(check.report).toMatchObject({ percent: 100, completed: true });
  });
});

describe("a mentor's approval", () => {
  it("counts for the certificate even when the AI check is below the pass mark", async () => {
    // Start clean: no passing check, no certificate.
    await prisma.certificate.deleteMany({ where: { courseId: fx.course.id } });
    await prisma.review.deleteMany({ where: { response: { blockId } } });
    await prisma.response.deleteMany({ where: { blockId } });
    await prisma.capstoneCheck.deleteMany({ where: { blockId } });
    headSha = "newsha";
    const check = await startCapstoneCheck({ blockId, user: await learnerUser(), body }, { source, fetchPage, grader: graderScoring({ "proposal-links": 0, readme: 0, tests: 0 }), inline: true });
    expect(check.report).toMatchObject({ completed: false });

    const before = await authed(request(app).get(`/api/v1/courses/${fx.course.slug}/certificate`));
    expect(before.body.data.eligibility).toMatchObject({ offered: true, eligible: false });
    expect(before.body.data.certificate).toBeNull();

    await sendCapstoneToMentor({ blockId, user: await learnerUser(), checkId: check.id });
    const pending = await prisma.response.findFirstOrThrow({ where: { blockId, status: "PENDING_REVIEW" } });
    const review = await authed(request(app).post(`/api/v1/teach/review/${pending.id}`).send({ verdict: "APPROVED", feedback: "Reviewed by hand: the work passes.", score: 1 }), mentorToken);
    expect(review.status).toBe(204);

    // The review recomputes progress, and this fixture's other chapters are not done; a real learner
    // at this gate has finished them all.
    await prisma.enrollment.update({ where: { id: fx.enrollment.id }, data: { completedAt: new Date(), percentComplete: 100 } });
    const after = await authed(request(app).get(`/api/v1/courses/${fx.course.slug}/certificate`));
    expect(after.body.data.eligibility).toEqual({ offered: true, eligible: true, missing: [] });
    expect(after.body.data.certificate).toMatchObject({ recipientName: "Test Learner" });
    expect(await prisma.certificate.count({ where: { enrollmentId: fx.enrollment.id } })).toBe(1);
  });

  it("does not count a check the mentor sent back", async () => {
    await prisma.certificate.deleteMany({ where: { courseId: fx.course.id } });
    await prisma.review.deleteMany({ where: { response: { blockId } } });
    await prisma.response.deleteMany({ where: { blockId } });
    await prisma.capstoneCheck.deleteMany({ where: { blockId } });
    headSha = "thirdsha";
    const check = await startCapstoneCheck({ blockId, user: await learnerUser(), body }, { source, fetchPage, grader: graderScoring({ "proposal-links": 0, readme: 0, tests: 0 }), inline: true });
    await sendCapstoneToMentor({ blockId, user: await learnerUser(), checkId: check.id });
    const pending = await prisma.response.findFirstOrThrow({ where: { blockId, status: "PENDING_REVIEW" } });
    const review = await authed(request(app).post(`/api/v1/teach/review/${pending.id}`).send({ verdict: "NEEDS_REVISION", feedback: "Add the tests.", score: 0 }), mentorToken);
    expect(review.status).toBe(204);
    await prisma.enrollment.update({ where: { id: fx.enrollment.id }, data: { completedAt: new Date(), percentComplete: 100 } });
    const after = await authed(request(app).get(`/api/v1/courses/${fx.course.slug}/certificate`));
    expect(after.body.data.eligibility).toMatchObject({ eligible: false });
    expect(await prisma.certificate.count({ where: { enrollmentId: fx.enrollment.id } })).toBe(0);
  });
});

describe("a course republish", () => {
  it("still counts a passing check made on the capstone's block in the earlier release", async () => {
    // A republish gives the capstone a new block and copies the learner's answers to it, but the
    // capstone checks stay on the old block. Level 1 learners who passed capstones 1 and 2 before the
    // November republish were shown them as missing.
    await prisma.certificate.deleteMany({ where: { courseId: fx.course.id } });
    await prisma.review.deleteMany({ where: { response: { blockId } } });
    await prisma.response.deleteMany({ where: { blockId } });
    await prisma.capstoneCheck.deleteMany({ where: { blockId } });
    headSha = "releasesha";
    const passing = await startCapstoneCheck({ blockId, user: await learnerUser(), body }, { source, fetchPage, grader: graderScoring({ "proposal-links": 2, readme: 2, tests: 2 }), inline: true });
    expect(passing.report).toMatchObject({ completed: true });

    // The new release's block for the same pack, in another chapter, with no checks on it. The old
    // block stays where it is, as an earlier release keeps it.
    const newBlock = await prisma.block.create({
      data: { id: `blk-capstone-new-${fx.tag}`, chapterId: fx.chapterB.id, type: "CAPSTONE_CHECK", order: 20, required: true, config: { title: "Capstone 4", pack: "capstone/capstone-4.yaml", rubric } },
    });
    try {
      await prisma.block.update({ where: { id: blockId }, data: { archivedAt: new Date() } });
      await prisma.enrollment.update({ where: { id: fx.enrollment.id }, data: { completedAt: new Date(), percentComplete: 100 } });
      const after = await authed(request(app).get(`/api/v1/courses/${fx.course.slug}/certificate`));
      expect(after.body.data.eligibility).toEqual({ offered: true, eligible: true, missing: [] });
      expect(after.body.data.certificate.evidence).toHaveLength(1);
    } finally {
      await prisma.block.update({ where: { id: blockId }, data: { archivedAt: null } });
      await prisma.block.delete({ where: { id: newBlock.id } });
    }
  });
});
