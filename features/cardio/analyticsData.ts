import { supabase } from "@/lib/supabase";
import { RUN_TYPES, type RunType } from "@/app/features/cardio/tracking/types";
import { routeSlot } from "./workoutOutdoor";
import { isRunningExercise, isRunningRecording, meters, type Run } from "./runMetrics";

type ExerciseLink = { exercise_id: string; order_index: number; exercises: { name: string } | null };
type LoggedExercise = ExerciseLink & {
  run_type: string | null;
  workout_set_history: { id: string; set_number: number; distance: number | null; time_seconds: number | null }[];
};
type HistoryRow = { id: string; client_save_id: string | null; completed_at: string; workout_exercise_history: LoggedExercise[] };
type RecordingRow = {
  id: string; workout_history_id: string | null; workout_slot: string | null; started_at: string; completed_at: string;
  distance_meters: number; moving_seconds: number; run_type: string | null; source: string;
  workout_history: { workout_exercise_history: ExerciseLink[] } | null;
};

export type AnalyticsRun = Run & { sourceLabel?: "gps" | "logged" };
const validType = (value: unknown): RunType | null =>
  typeof value === "string" && (RUN_TYPES as readonly string[]).includes(value)
    ? value as RunType : null;

const finitePositive = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
};

/**
 * Include device runs and history-backed cardio. No GPS coordinates are fetched here.
 * Device and cloud copies of the same recording share an ID, so never double count.
 */
export async function loadAnalyticsRuns(owner: string, local: Run[] = []): Promise<AnalyticsRun[]> {
  const [recordings, history] = await Promise.all([
    supabase.from("cardio_recordings")
      .select("id,workout_history_id,started_at,completed_at,distance_meters,moving_seconds,run_type,source,workout_slot,workout_history(workout_exercise_history(exercise_id,order_index,exercises(name)))")
      .eq("user_id", owner).eq("status", "completed")
      .order("started_at", { ascending: false }).limit(1000).returns<RecordingRow[]>(),
    supabase.from("workout_history")
      .select("id,client_save_id,completed_at,workout_exercise_history(id,exercise_id,order_index,run_type,exercises(name,type),workout_set_history(id,set_number,distance,time_seconds))")
      .eq("user_id", owner).order("completed_at", { ascending: false }).limit(1000).returns<HistoryRow[]>(),
  ]);
  if (recordings.error) throw recordings.error;
  if (history.error) throw history.error;

  const completed = new Map<string, AnalyticsRun>();
  const covered = new Set<string>();
  const standaloneSlots = new Map<string, string>();
  const draftParents = new Map<string, string>();
  for (const parent of history.data ?? []) {
    if (parent.client_save_id) draftParents.set(parent.client_save_id, parent.id);
    const exercises = parent.workout_exercise_history ?? [];
    const [exercise] = exercises;
    if (exercises.length === 1 && exercise.workout_set_history.length === 1 &&
        isRunningExercise(exercise.exercises?.name ?? "")) {
      standaloneSlots.set(parent.id, routeSlot(exercise.exercise_id, exercise.order_index, exercise.workout_set_history[0].set_number));
    }
  }
  function cover(historyId?: string | null, slot?: string | null) {
    if (!historyId) return;
    const matched = slot ?? standaloneSlots.get(historyId);
    if (matched) covered.add(historyId + "/" + matched);
  }
  for (const run of local) {
    if (run.owner !== owner || !isRunningRecording(run) || run.end === null ||
        !finitePositive(meters(run)) || !finitePositive(run.accumulatedMs)) continue;
    completed.set(run.id, { ...run, sourceLabel: "gps" });
    const target = run.workoutSet;
    cover(run.historyId ?? draftParents.get(target?.draftId ?? run.id),
      target && routeSlot(target.exerciseId, target.orderIndex, target.setNumber));
  }

  for (const row of recordings.data ?? []) {
    const exercises = row.workout_history?.workout_exercise_history ?? [];
    const slot = row.workout_slot;
    if (slot) {
      const associated = exercises.find(exercise =>
        slot.startsWith(exercise.exercise_id + ":" + exercise.order_index + ":"));
      if (!isRunningExercise(associated?.exercises?.name ?? "")) continue;
    } else {
      // Standalone runs create a single Outdoor Run exercise. Older unlinked
      // standalone recordings can still be identified by their required run type.
      const running = exercises.length ? exercises.length === 1 && isRunningExercise(exercises[0].exercises?.name ?? "") : validType(row.run_type);
      if (!running) continue;
    }
    if (completed.has(row.id)) {
      cover(row.workout_history_id, row.workout_slot);
      continue;
    }
    const start = Date.parse(row.started_at);
    const end = Date.parse(row.completed_at);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const distance = finitePositive(row.distance_meters);
    const seconds = finitePositive(row.moving_seconds);
    if (!distance || !seconds) continue;
    cover(row.workout_history_id, row.workout_slot);
    completed.set(row.id, {
      version: 1, id: row.id, owner, start, end, activeSince: null,
      accumulatedMs: seconds * 1000, points: [], leg: 0, rejected: 0,
      type: validType(row.run_type), effort: null,
      historyId: row.workout_history_id ?? null, routeSynced: true,
      summaryMeters: distance, sourceLabel: row.source === "manual" ? "logged" : "gps",
    });
  }

  for (const parent of history.data ?? []) {
    const date = Date.parse(parent.completed_at);
    if (!Number.isFinite(date)) continue;
    for (const exercise of parent.workout_exercise_history ?? []) {
      const name = String(exercise.exercises?.name ?? "");
      if (!isRunningExercise(name)) continue;
      for (const set of exercise.workout_set_history ?? []) {
        const slot = routeSlot(exercise.exercise_id, exercise.order_index, set.set_number);
        if (covered.has(parent.id + "/" + slot)) continue;
        const distanceKm = finitePositive(set.distance);
        const duration = finitePositive(set.time_seconds);
        if (!distanceKm || !duration) continue;
        const id = "history:" + set.id;
        completed.set(id, {
          version: 1, id, owner, start: date - duration * 1000, end: date,
          activeSince: null, accumulatedMs: duration * 1000, points: [],
          summaryMeters: distanceKm * 1000, leg: 0, rejected: 0, type: validType(exercise.run_type),
          effort: null, historyId: parent.id, routeSynced: false, sourceLabel: "logged",
        });
      }
    }
  }
  return [...completed.values()].sort((a, b) => b.start - a.start);
}

/** Prefer the logged set's distance; the recording is a fallback, not an extra run. */
export async function loadWeeklyDistance(owner: string, since: string) {
  const [history, recordings] = await Promise.all([
    supabase.from("workout_history")
      .select("id,completed_at,workout_exercise_history(workout_set_history(distance))")
      .eq("user_id", owner).gte("completed_at", since)
      .order("completed_at", { ascending: false }).limit(1000),
    supabase.from("cardio_recordings")
      .select("id,workout_history_id,completed_at,distance_meters")
      .eq("user_id", owner).eq("status", "completed")
      .gte("completed_at", since).limit(1000),
  ]);
  if (history.error) throw history.error;
  if (recordings.error) throw recordings.error;
  const byHistory = new Map<string, number>();
  const totals: { date: number; km: number }[] = [];
  for (const raw of history.data ?? []) {
    const row = raw as any;
    const km = (row.workout_exercise_history ?? []).reduce(
      (sum: number, exercise: any) => sum + (exercise.workout_set_history ?? []).reduce(
        (sets: number, set: any) => sets + finitePositive(set.distance), 0), 0);
    byHistory.set(row.id, km);
    if (km > 0) totals.push({ date: Date.parse(row.completed_at), km });
  }
  for (const raw of recordings.data ?? []) {
    const row = raw as any;
    const distance = finitePositive(row.distance_meters) / 1000;
    if (!distance || byHistory.get(row.workout_history_id) || !row.completed_at) continue;
    totals.push({ date: Date.parse(row.completed_at), km: distance });
  }
  return totals.filter(item => Number.isFinite(item.date));
}
