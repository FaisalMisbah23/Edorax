import { describe, expect, it } from "vitest";
import { assembleDailyProgress } from "../../../../src/services/integrations/progress.js";

const chapter = (id: string, title: string, moduleTitle: string | null = null) => ({
  id,
  title,
  module: moduleTitle ? { title: moduleTitle } : null,
});

describe("assembleDailyProgress", () => {
  it("puts a completion on the day it was completed, not the day it was started", () => {
    const days = assembleDailyProgress({
      activity: [],
      completed: [
        {
          score: 8,
          maxScore: 10,
          timeSpentSeconds: 3600,
          completedAt: new Date("2026-11-28T09:15:00.000Z"),
          chapter: chapter("ch_1", "Hooks and state", "React"),
        },
      ],
      sessions: [
        {
          chapterId: "ch_1",
          startedAt: new Date("2026-11-26T20:00:00.000Z"),
          activeSeconds: 1200,
          chapter: chapter("ch_1", "Hooks and state", "React"),
        },
      ],
    });

    expect(days.map((d) => d.date)).toEqual(["2026-11-26", "2026-11-28"]);
    expect(days[0].chapters_completed).toEqual([]);
    expect(days[0].chapters_worked_on[0]).toMatchObject({ id: "ch_1", active_seconds: 1200 });
    expect(days[1].chapters_completed[0]).toMatchObject({
      id: "ch_1",
      title: "Hooks and state",
      module_title: "React",
      score: 8,
      max_score: 10,
    });
  });

  it("adds up repeat sittings at one chapter instead of repeating it", () => {
    const days = assembleDailyProgress({
      activity: [{ date: new Date("2026-11-28T00:00:00.000Z"), activeSeconds: 2400 }],
      completed: [],
      sessions: [
        { chapterId: "ch_1", startedAt: new Date("2026-11-28T08:00:00.000Z"), activeSeconds: 600, chapter: chapter("ch_1", "Hooks") },
        { chapterId: "ch_1", startedAt: new Date("2026-11-28T13:00:00.000Z"), activeSeconds: 900, chapter: chapter("ch_1", "Hooks") },
        { chapterId: "ch_2", startedAt: new Date("2026-11-28T19:00:00.000Z"), activeSeconds: 300, chapter: chapter("ch_2", "Effects") },
      ],
    });

    expect(days).toHaveLength(1);
    expect(days[0].chapters_worked_on).toEqual([
      { id: "ch_1", title: "Hooks", module_title: null, active_seconds: 1500 },
      { id: "ch_2", title: "Effects", module_title: null, active_seconds: 300 },
    ]);
    // The day's own total comes from DailyActivity, never from adding sittings:
    // time outside a study session counts too, and double counting it would
    // flatter every learner.
    expect(days[0].active_seconds).toBe(2400);
  });

  it("keeps a day they showed up but finished nothing", () => {
    const days = assembleDailyProgress({
      activity: [{ date: new Date("2026-11-27T00:00:00.000Z"), activeSeconds: 2280 }],
      completed: [],
      sessions: [],
    });

    expect(days).toEqual([
      { date: "2026-11-27", active_seconds: 2280, chapters_completed: [], chapters_worked_on: [] },
    ]);
  });

  it("leaves out a day with nothing at all, so a gap stays a gap", () => {
    const days = assembleDailyProgress({
      activity: [
        { date: new Date("2026-11-26T00:00:00.000Z"), activeSeconds: 1200 },
        { date: new Date("2026-11-27T00:00:00.000Z"), activeSeconds: 0 },
        { date: new Date("2026-11-28T00:00:00.000Z"), activeSeconds: 900 },
      ],
      completed: [],
      sessions: [],
    });

    expect(days.map((d) => d.date)).toEqual(["2026-11-26", "2026-11-28"]);
  });

  it("returns the days oldest first", () => {
    const days = assembleDailyProgress({
      activity: [
        { date: new Date("2026-11-30T00:00:00.000Z"), activeSeconds: 100 },
        { date: new Date("2026-11-01T00:00:00.000Z"), activeSeconds: 100 },
        { date: new Date("2026-11-15T00:00:00.000Z"), activeSeconds: 100 },
      ],
      completed: [],
      sessions: [],
    });

    expect(days.map((d) => d.date)).toEqual(["2026-11-01", "2026-11-15", "2026-11-30"]);
  });

  it("survives a chapter with no module", () => {
    const days = assembleDailyProgress({
      activity: [],
      completed: [
        {
          score: 0,
          maxScore: 0,
          timeSpentSeconds: 0,
          completedAt: new Date("2026-11-28T10:00:00.000Z"),
          chapter: chapter("ch_loose", "Standalone chapter"),
        },
      ],
      sessions: [],
    });

    expect(days[0].chapters_completed[0].module_title).toBeNull();
  });
});
