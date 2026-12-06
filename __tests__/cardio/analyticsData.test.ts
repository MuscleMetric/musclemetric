import { supabase } from "@/lib/supabase";
import { loadAnalyticsRuns, loadWeeklyDistance } from "@/features/cardio/analyticsData";
import type { Run } from "@/features/cardio/runMetrics";

jest.mock("@/lib/supabase", () => ({ supabase: { from: jest.fn() } }));

function chain(data: unknown[]) {
  const q: any = {};
  for (const method of ["select", "eq", "gte", "order"]) q[method] = jest.fn(() => q);
  q.limit = jest.fn(() => Object.assign(Promise.resolve({ data, error: null }), { returns: () => Promise.resolve({ data, error: null }) }));
  return q;
}
const from = supabase.from as unknown as jest.Mock;
const date = "2026-11-20T12:00:00.000Z";

beforeEach(() => from.mockReset());

test("distance totals use workout sets once, with GPS as a fallback only", async () => {
  const history = [
    { id: "a", completed_at: date, workout_exercise_history: [{ workout_set_history: [{ distance: 5 }] }] },
    { id: "b", completed_at: date, workout_exercise_history: [] },
  ];
  const recordings = [
    { id: "gps-a", workout_history_id: "a", completed_at: date, distance_meters: 5000 },
    { id: "gps-b", workout_history_id: "b", completed_at: date, distance_meters: 2500 },
  ];
  from.mockImplementation((table: string) => chain(table === "workout_history" ? history : recordings));
  const result = await loadWeeklyDistance("owner", "2026-11-01T00:00:00Z");
  expect(result.map(x => x.km)).toEqual([5, 2.5]);
});

test("run history merges an iPhone recording once and includes separate manually logged runs", async () => {
  const device: Run = { version: 1, id: "gps-a", owner: "owner",
    start: Date.parse(date) - 1800000, end: Date.parse(date), accumulatedMs: 1800000,
    activeSince: null, points: [], summaryMeters: 5000, leg: 0, rejected: 0, type: "tempo",
    effort: null, historyId: "a", routeSynced: true };
  const gps = [{ id: "gps-a", workout_history_id: "a", started_at: date, completed_at: date,
    distance_meters: 5000, moving_seconds: 1800, source: "gps", run_type: "tempo" }];
  const history = [
    { id: "a", completed_at: date, workout_exercise_history: [
      { id: "exercise-a", exercises: { name: "Outdoor Run" },
        workout_set_history: [{ id: "set-a", distance: 5, time_seconds: 1800 }] }] },
    { id: "b", completed_at: date, workout_exercise_history: [
      { id: "exercise-b", exercises: { name: "Treadmill Run" },
        workout_set_history: [{ id: "set-b", distance: 4, time_seconds: 1600 }] }] },
  ];
  from.mockImplementation((table: string) => chain(table === "workout_history" ? history : gps));
  const result = await loadAnalyticsRuns("owner", [device]);
  expect(result.map(r => r.id).sort()).toEqual(["gps-a", "history:set-b"]);
  expect(result.find(r => r.id === "history:set-b")?.summaryMeters).toBe(4000);
});

test.each(["Outdoor Run", "Outdoor Walk", "Outdoor Ride"])("matches the GPS set of %s and preserves other runs", async name => {
  const recorded = { exercise_id: "gps-ex", order_index: 0, exercises: { name }, workout_set_history: [
    { id: "gps", set_number: 1, distance: 4, time_seconds: 1200 },
    { id: "second", set_number: 2, distance: 2, time_seconds: 600 },
  ] };
  const manual = { exercise_id: "manual-ex", order_index: 1, exercises: { name: "Outdoor Run" },
    workout_set_history: [{ id: "manual", set_number: 1, distance: 1, time_seconds: 240 }] };
  const exercises = [recorded, manual];
  const gps = { id: "route", workout_history_id: "parent", workout_slot: "gps-ex:0:1",
    workout_history: { workout_exercise_history: exercises }, started_at: date, completed_at: date,
    distance_meters: 4000, moving_seconds: 1200, run_type: null };
  const parent = { id: "parent", client_save_id: "draft", completed_at: date, workout_exercise_history: exercises };
  const local: Run = { version: 1, type: null, effort: null, routeSynced: false, historyId: null,
    leg: 0, rejected: 0, activeSince: null, id: "route", owner: "owner", end: Date.parse(date), start: Date.parse(date) - 1200000,
    points: [], summaryMeters: 4000, accumulatedMs: 1200000,
    workoutSet: { exerciseId: "gps-ex", orderIndex: 0, setNumber: 1, draftId: "draft", name } };
  const expected = name === "Outdoor Run" ? ["history:manual", "history:second", "route"] : ["history:manual"];
  for (const [cloud, device] of [[[gps], []], [[], [local]], [[gps], [local]]] as const) {
    from.mockImplementation((table: string) => chain(table === "workout_history" ? [parent] : [...cloud]));
    const runs = await loadAnalyticsRuns("owner", [...device]);
    expect(runs.map(run => run.id).sort()).toEqual(expected);
    expect(runs.find(run => run.id === "history:manual")).toMatchObject({ summaryMeters: 1000, accumulatedMs: 240000 });
  }
});
