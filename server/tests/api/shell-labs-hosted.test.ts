import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createApp } from "../../src/app.js";
import { env, rateLimitsEnabled } from "../../src/config/env.js";
import { prisma } from "../../src/db/prisma.js";
import { createSession } from "../../src/services/auth/session.js";

// Hosted shell labs run on Community Cloud's lab machines through its Labs API. A small fake of
// that API stands in for it here: it keeps sessions in memory and answers a check script with
// exit code 0 when the test has put the script in `passing`.

const app = createApp();
const tag = randomUUID().slice(0, 8);
const hostedSlug = `hosted-lab-${tag}`;
const browserSlug = `hosted-browser-lab-${tag}`;
const unpinnedSlug = `hosted-unpinned-lab-${tag}`;
const retiredSlug = `hosted-retired-lab-${tag}`;
const slugs = [hostedSlug, browserSlug, unpinnedSlug, retiredSlug];
const userIds: string[] = [];
let userId = "";
let auth: Record<string, string> = {};
let otherAuth: Record<string, string> = {};
let limitAuth: Record<string, string> = {};

const CHECK = "test -f /root/done";
const MISTAKE = "test -f /root/wrong";

const lab = (slug: string, machine: Record<string, unknown>) => ({
  slug,
  topic: "linux",
  level: "beginner",
  title: "Hosted test",
  summary: "x",
  minutes: 10,
  machine: { name: "box", image: "ubuntu:24.04", ...machine },
  setup: "echo the lab's own setup",
  steps: [
    {
      id: "one",
      goal: "Do it",
      checks: [{ id: "c", label: "Done", run: CHECK, fail: "Not yet." }],
      mistakes: [{ when: MISTAKE, say: "That is the wrong file." }],
      solution: "touch /root/done",
    },
  ],
});

// ---- The fake Labs API ----

type FakeSession = { id: string; lab: { slug: string; version?: string }; learner: string; state: string; machines: unknown[]; created_at: string; expires_at: string };
type Seen = { method: string; path: string; auth: string; body: Record<string, unknown> };
const sessions = new Map<string, FakeSession>();
const passing = new Set<string>();
let seen: Seen[] = [];
let full = false;
let fake: Server;

function fakeLabsApi(): Server {
  return createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      const path = (req.url ?? "").replace(/^\/labs\/v1/, "");
      seen.push({ method: req.method ?? "", path, auth: req.headers.authorization ?? "", body });
      const send = (status: number, data?: unknown, headers: Record<string, string> = {}) => {
        res.writeHead(status, { "content-type": "application/json", ...headers });
        res.end(data === undefined ? "" : JSON.stringify(data));
      };
      if (req.headers.authorization !== "Bearer test-key") return send(401, { error: "Unknown key", code: "unauthorized" });
      if (req.method === "POST" && path === "/sessions") {
        if (full) return send(503, { error: "No lab machine has room right now.", code: "no_capacity" }, { "retry-after": "0" });
        const lab = body.lab as FakeSession["lab"];
        const live = [...sessions.values()].find((s) => s.learner === body.learner && s.lab.slug === lab.slug);
        if (live) return send(200, live);
        const session: FakeSession = {
          id: `s-${randomUUID().slice(0, 8)}`,
          lab,
          learner: String(body.learner),
          state: "ready",
          machines: [],
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 3_600_000).toISOString(),
        };
        sessions.set(session.id, session);
        return send(201, session);
      }
      const match = /^\/sessions\/([^/]+)(\/exec|\/terminals|\/start)?$/.exec(path);
      const session = match ? sessions.get(decodeURIComponent(match[1] ?? "")) : undefined;
      if (!session) return send(404, { error: "No such session", code: "not_found" });
      if (req.method === "GET" && !match?.[2]) return send(200, session);
      if (req.method === "DELETE" && !match?.[2]) {
        sessions.delete(session.id);
        return send(204);
      }
      if (req.method === "POST" && match?.[2] === "/exec") {
        const runs = body.runs as { script: string }[];
        const results = runs.map((run) => ({ exit_code: passing.has(run.script) ? 0 : 1, timed_out: false, output: "", duration_ms: 1 }));
        return send(200, { results });
      }
      if (req.method === "POST" && match?.[2] === "/start") {
        session.state = "ready";
        return send(200, session);
      }
      if (req.method === "POST" && match?.[2] === "/terminals") {
        return send(201, { url: "wss://labs.test/labs/v1/terminal?ticket=one-time", expires_at: new Date(Date.now() + 60_000).toISOString() });
      }
      send(404, { error: "Not found", code: "not_found" });
    });
  });
}

async function makeUser(name: string): Promise<Record<string, string>> {
  const user = await prisma.user.create({ data: { email: `${name}-${tag}@test.local`, name, role: "MENTEE", emailVerified: new Date() } });
  userIds.push(user.id);
  if (!userId) userId = user.id;
  return { Authorization: `Bearer ${(await createSession(user.id)).sessionToken}` };
}

const hostedOn = () => {
  env.CC_LABS_URL = `http://127.0.0.1:${(fake.address() as AddressInfo).port}/labs/v1`;
  env.CC_LABS_KEY = "test-key";
};
const hostedOff = () => {
  env.CC_LABS_URL = undefined;
  env.CC_LABS_KEY = undefined;
};

beforeAll(async () => {
  fake = fakeLabsApi();
  await new Promise<void>((resolve) => fake.listen(0, "127.0.0.1", resolve));
  auth = await makeUser("hosted-lab");
  otherAuth = await makeUser("hosted-lab-other");
  limitAuth = await makeUser("hosted-lab-limit");
  const row = { topic: "linux", level: "beginner", title: "Hosted test", summary: "x", minutes: 10, position: 9999, contentHash: "x" };
  await prisma.shellLab.createMany({
    data: [
      { ...row, slug: hostedSlug, active: true, data: { ...lab(hostedSlug, { vm: true }), machines: [{ name: "web", image: "ubuntu:24.04", setup: "echo web" }] } },
      { ...row, slug: browserSlug, active: true, data: lab(browserSlug, { packages: ["nano"] }) },
      { ...row, slug: unpinnedSlug, active: true, data: lab(unpinnedSlug, { image: "ubuntu:latest", vm: true }) },
      { ...row, slug: retiredSlug, active: false, data: lab(retiredSlug, { vm: true }) },
    ],
  });
});

afterAll(async () => {
  hostedOff();
  await new Promise((resolve) => fake.close(resolve));
  await prisma.shellLabProgress.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.shellLab.deleteMany({ where: { slug: { in: slugs } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

beforeEach(() => {
  seen = [];
  full = false;
});

const catalogue = async () =>
  (await request(app).get("/api/v1/shell-labs/public")).body.data.labs as { slug: string; browser: boolean; hosted: boolean }[];

describe("hosted shell labs, not set up", () => {
  beforeAll(hostedOff);

  it("marks no lab hosted and keeps the routes off", async () => {
    expect((await catalogue()).find((item) => item.slug === hostedSlug)?.hosted).toBe(false);
    expect((await request(app).get(`/api/v1/shell-labs/hosted/labs/${hostedSlug}`).set(auth)).status).toBe(404);
    const start = await request(app).post(`/api/v1/shell-labs/hosted/labs/${hostedSlug}/start`).set(auth);
    expect(start.status).toBe(503);
    expect(start.body.code).toBe("HOSTED_LABS_OFF");
    expect(seen).toHaveLength(0);
  });
});

describe("hosted shell labs", () => {
  beforeAll(hostedOn);
  afterAll(hostedOff);

  it("needs a signed-in user", async () => {
    expect((await request(app).get(`/api/v1/shell-labs/hosted/labs/${hostedSlug}`)).status).toBe(401);
    expect((await request(app).post(`/api/v1/shell-labs/hosted/labs/${hostedSlug}/start`)).status).toBe(401);
  });

  it("marks only labs the browser cannot run and Community Cloud can as hosted", async () => {
    const labs = await catalogue();
    expect(labs.find((item) => item.slug === hostedSlug)).toMatchObject({ browser: false, hosted: true });
    expect(labs.find((item) => item.slug === browserSlug)).toMatchObject({ browser: true, hosted: false });
    expect(labs.find((item) => item.slug === unpinnedSlug)).toMatchObject({ browser: false, hosted: false });
  });

  it("sends the page the lab without check scripts, mistakes, solutions or setup", async () => {
    const response = await request(app).get(`/api/v1/shell-labs/hosted/labs/${hostedSlug}`).set(auth);
    expect(response.status).toBe(200);
    const sent = response.body.data.lab;
    expect(sent.slug).toBe(hostedSlug);
    expect(sent.steps[0].checks[0]).toEqual({ id: "c", label: "Done", run: "", fail: "Not yet." });
    expect(JSON.stringify(sent)).not.toContain(CHECK);
    expect(JSON.stringify(sent)).not.toContain(MISTAKE);
    expect(sent.steps[0].solution).toBeUndefined();
    expect(sent.setup).toBeUndefined();
    expect(sent.machines).toBeUndefined();
  });

  it("answers 404 for a browser lab, a lab Community Cloud cannot run, a retired lab and an unknown lab", async () => {
    for (const slug of [browserSlug, unpinnedSlug, retiredSlug, `missing-${tag}`]) {
      expect((await request(app).get(`/api/v1/shell-labs/hosted/labs/${slug}`).set(auth)).status).toBe(404);
    }
  });

  it("runs a lab: start, checks on the server, saved progress, terminal, stop", async () => {
    const start = await request(app).post(`/api/v1/shell-labs/hosted/labs/${hostedSlug}/start`).set(auth).send({});
    expect(start.status).toBe(200);
    const view = start.body.data;
    expect(view).toMatchObject({ state: "ready" });
    expect(view.learner).toBeUndefined();
    const created = seen.find((call) => call.method === "POST" && call.path === "/sessions");
    expect(created?.auth).toBe("Bearer test-key");
    expect(created?.body).toMatchObject({ learner: userId, exclusive: true, network: "private", lab: { slug: hostedSlug } });
    expect((created?.body.lab as { version?: string }).version).toMatch(/^[0-9a-f]{16}$/);
    const machines = created?.body.machines as { name: string; setup?: string; vm?: boolean }[];
    expect(machines.map((m) => m.name)).toEqual(["box", "web"]);
    expect(machines[0]).toMatchObject({ setup: "echo the lab's own setup", vm: true });

    const status = await request(app).get(`/api/v1/shell-labs/hosted/sessions/${view.id}`).set(auth);
    expect(status.status).toBe(200);
    expect(status.headers["cache-control"]).toBe("no-store");

    // Not done yet, and the learner made the listed mistake.
    passing.add(MISTAKE);
    const before = await request(app).post(`/api/v1/shell-labs/hosted/sessions/${view.id}/check`).set(auth).send({ stepIds: ["one"] });
    expect(before.status).toBe(200);
    expect(before.body.data[0]).toMatchObject({ stepId: "one", passed: false, mistake: "That is the wrong file." });
    expect(await prisma.shellLabProgress.findUnique({ where: { userId_labSlug: { userId, labSlug: hostedSlug } } })).toBeNull();

    // The quiet live check does not ask about mistakes.
    seen = [];
    await request(app).post(`/api/v1/shell-labs/hosted/sessions/${view.id}/check`).set(auth).send({ stepIds: ["one"], mistakes: false });
    expect(seen.filter((call) => call.path.endsWith("/exec")).flatMap((call) => call.body.runs as { script: string }[]).map((run) => run.script)).toEqual([CHECK]);

    // Done: the server saw the check pass and saved the step.
    passing.add(CHECK);
    const after = await request(app).post(`/api/v1/shell-labs/hosted/sessions/${view.id}/check`).set(auth).send({ stepIds: ["one"] });
    expect(after.body.data[0]).toMatchObject({ stepId: "one", passed: true });
    const progress = await prisma.shellLabProgress.findUnique({ where: { userId_labSlug: { userId, labSlug: hostedSlug } } });
    expect(progress?.steps).toEqual(["one"]);

    const terminal = await request(app).post(`/api/v1/shell-labs/hosted/sessions/${view.id}/terminal`).set(auth).send({ cols: 1000, rows: 30 });
    expect(terminal.status).toBe(200);
    expect(terminal.body.data.url).toMatch(/^wss:\/\//);
    expect(seen.find((call) => call.path.endsWith("/terminals"))?.body).toEqual({ cols: 400, rows: 30 });

    const stop = await request(app).delete(`/api/v1/shell-labs/hosted/sessions/${view.id}`).set(auth);
    expect(stop.status).toBe(204);
    expect(sessions.has(view.id)).toBe(false);
    passing.clear();
  });

  it("starts a session its idle limit stopped again, so the learner's work is still there", async () => {
    const resumeAuth = await makeUser("hosted-lab-resume");
    const id = (await request(app).post(`/api/v1/shell-labs/hosted/labs/${hostedSlug}/start`).set(resumeAuth).send({})).body.data.id as string;
    const live = sessions.get(id);
    if (!live) throw new Error("the fake has no such session");
    live.state = "stopped";
    seen = [];
    const again = await request(app).post(`/api/v1/shell-labs/hosted/labs/${hostedSlug}/start`).set(resumeAuth).send({});
    expect(again.status).toBe(200);
    expect(again.body.data).toMatchObject({ id, state: "ready" });
    expect(seen.map((call) => `${call.method} ${call.path}`)).toEqual(["POST /sessions", `POST /sessions/${id}/start`]);
    await request(app).delete(`/api/v1/shell-labs/hosted/sessions/${id}`).set(resumeAuth);
  });

  it("refuses a bad check: no steps, too many, or a step the lab does not have", async () => {
    const { id } = (await request(app).post(`/api/v1/shell-labs/hosted/labs/${hostedSlug}/start`).set(auth).send({})).body.data;
    for (const body of [{}, { stepIds: [] }, { stepIds: "one" }, { stepIds: Array.from({ length: 51 }, (_, i) => `s${i}`) }]) {
      expect((await request(app).post(`/api/v1/shell-labs/hosted/sessions/${id}/check`).set(auth).send(body)).status).toBe(400);
    }
    const unknown = await request(app).post(`/api/v1/shell-labs/hosted/sessions/${id}/check`).set(auth).send({ stepIds: ["nope"] });
    expect(unknown.status).toBe(400);
    expect(unknown.body.code).toBe("LABS_INVALID_REQUEST");
    await request(app).delete(`/api/v1/shell-labs/hosted/sessions/${id}`).set(auth);
  });

  it("keeps one learner out of another learner's session", async () => {
    const { id } = (await request(app).post(`/api/v1/shell-labs/hosted/labs/${hostedSlug}/start`).set(auth).send({})).body.data;
    expect((await request(app).get(`/api/v1/shell-labs/hosted/sessions/${id}`).set(otherAuth)).status).toBe(404);
    expect((await request(app).post(`/api/v1/shell-labs/hosted/sessions/${id}/check`).set(otherAuth).send({ stepIds: ["one"] })).status).toBe(404);
    expect((await request(app).post(`/api/v1/shell-labs/hosted/sessions/${id}/terminal`).set(otherAuth).send({})).status).toBe(404);
    expect((await request(app).delete(`/api/v1/shell-labs/hosted/sessions/${id}`).set(otherAuth)).status).toBe(404);
    expect(sessions.has(id)).toBe(true);
    await request(app).delete(`/api/v1/shell-labs/hosted/sessions/${id}`).set(auth);
  });

  it("passes on the Labs API's message when no lab machine has room", async () => {
    full = true;
    const start = await request(app).post(`/api/v1/shell-labs/hosted/labs/${hostedSlug}/start`).set(otherAuth).send({});
    expect(start.status).toBe(503);
    expect(start.body).toMatchObject({ code: "LABS_NO_CAPACITY", message: "No lab machine has room right now." });
  });

  it("reports a key the Labs API refuses as a setup problem, not as a sign-in error", async () => {
    env.CC_LABS_KEY = "revoked-key";
    try {
      const start = await request(app).post(`/api/v1/shell-labs/hosted/labs/${hostedSlug}/start`).set(otherAuth).send({});
      expect(start.status).toBe(502);
      expect(start.body.code).toBe("LABS_NOT_SET_UP");
    } finally {
      env.CC_LABS_KEY = "test-key";
    }
  });

  it.skipIf(!rateLimitsEnabled)("limits how often one learner starts labs", async () => {
    const start = () => request(app).post(`/api/v1/shell-labs/hosted/labs/${hostedSlug}/start`).set(limitAuth).send({});
    for (let i = 0; i < 10; i++) expect((await start()).status).toBe(200);
    expect((await start()).status).toBe(429);
  });
});
