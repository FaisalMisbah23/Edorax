// A shell lab on Community Cloud's lab machines. The runtime has the same methods as
// BrowserLabRuntime, so the lab page runs either one. Its calls go to this site's own API
// (/api/v1/shell-labs/hosted), which holds the service key and runs the checks; only the
// terminal connects to the lab machines directly, with a single-use address from that API.
import { ApiError, apiFetch } from "@/lib/api-client";
import { HostedLabRuntime, type HostedLabApi, type SessionView, type StepResult } from "./sdk/browser";

const BASE = "/api/v1/shell-labs/hosted";
const id = (value: string) => encodeURIComponent(value);
const STOPPED = "The lab was stopped.";
const remove = (session: string) => apiFetch<void>(`${BASE}/sessions/${id(session)}`, { method: "DELETE" });

/**
 * HostedLabRuntime with three additions the lab page needs:
 * - stop() also ends a session that is still starting. Lab machines cost money while they run, and
 *   the page calls stop() when the learner leaves, even in the middle of a start.
 * - Once the server says the session is gone, has ended or has stopped (its time ran out, it was
 *   idle too long, or the learner started another lab), `running` turns false, so the page stops
 *   checking a session that no longer runs.
 * - The next start() after that asks the server again instead of keeping the old session: the
 *   server starts a stopped session again (its machines kept their work) or makes a new one.
 */
export class HostedShellLabRuntime {
  readonly #api: HostedLabApi;
  #inner: HostedLabRuntime;
  /** Bumped by stop(): a start that began before it gives up instead of keeping a session. */
  #generation = 0;
  /** The generation when start() was called. A stop() after that call cancels the start. */
  #startedIn = 0;
  /** The session the current start created or picked up, from its first answer until stop(). */
  #pending: string | null = null;
  #ended = false;

  constructor(slug: string) {
    this.#api = {
      start: async () => {
        const generation = this.#startedIn;
        if (generation !== this.#generation) throw new Error(STOPPED);
        const view = await apiFetch<SessionView>(`${BASE}/labs/${id(slug)}/start`, { method: "POST", json: {} });
        if (generation !== this.#generation) {
          await remove(view.id).catch(() => undefined);
          throw new Error(STOPPED);
        }
        this.#pending = view.id;
        return view;
      },
      status: async (session) => {
        if (session !== this.#pending) throw new Error(STOPPED);
        const view = await apiFetch<SessionView>(`${BASE}/sessions/${id(session)}`, { cache: "no-store" });
        if (session !== this.#pending) throw new Error(STOPPED);
        return view;
      },
      check: (session, stepIds, { mistakes }) =>
        apiFetch<StepResult[]>(`${BASE}/sessions/${id(session)}/check`, { method: "POST", json: { stepIds, mistakes } }),
      terminal: (session, cols, rows) => apiFetch<{ url: string }>(`${BASE}/sessions/${id(session)}/terminal`, { method: "POST", json: { cols, rows } }),
      stop: async (session) => {
        await remove(session);
      },
    };
    this.#inner = new HostedLabRuntime(this.#api);
  }

  get running(): boolean {
    return this.#inner.running && !this.#ended;
  }

  start(onStage: Parameters<HostedLabRuntime["start"]>[0]): Promise<void> {
    this.#startedIn = this.#generation;
    if (this.#ended) {
      // Forget the session that stopped running without deleting it: the server answers the
      // learner's session of this lab again, and starts it again if its idle limit stopped it.
      this.#inner = new HostedLabRuntime(this.#api);
      this.#pending = null;
      this.#ended = false;
    }
    return this.#inner.start(onStage);
  }

  openTerminal(cols: number, rows: number): ReturnType<HostedLabRuntime["openTerminal"]> {
    return this.#inner.openTerminal(cols, rows);
  }

  async check(steps: { id: string }[], options: { mistakes?: boolean } = {}): Promise<StepResult[]> {
    const inner = this.#inner;
    const session = inner.sessionId;
    try {
      return await inner.check(steps, options);
    } catch (error) {
      // 404: no such session any more; 409: it is no longer ready; 410: it has ended. Only for the
      // session this check ran on: a Restart may have replaced it while the check was running.
      if (error instanceof ApiError && [404, 409, 410].includes(error.status) && inner === this.#inner && inner.sessionId === session) {
        this.#ended = true;
      }
      throw error;
    }
  }

  async stop(): Promise<void> {
    this.#generation += 1;
    const pending = this.#pending;
    const live = this.#inner.sessionId;
    this.#pending = null;
    this.#ended = false;
    await this.#inner.stop();
    if (pending && pending !== live) {
      await remove(pending).catch(() => undefined);
    }
  }
}

export function hostedLabRuntime(slug: string): HostedShellLabRuntime {
  return new HostedShellLabRuntime(slug);
}
