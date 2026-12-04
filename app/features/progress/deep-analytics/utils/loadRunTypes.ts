import { supabase } from "@/lib/supabase";
import type { DeepAnalyticsPayload } from "../types";

export async function loadRunTypes(payload: DeepAnalyticsPayload): Promise<DeepAnalyticsPayload> {
  const { cardio, meta } = payload;
  if (!cardio?.sessions.length || !/run|treadmill|jog/i.test(meta.exercise_name)) return payload;
  const ids = cardio.sessions.map(s => s.session_id);
  const [logged, recorded] = await Promise.all([
    supabase.from("workout_exercise_history").select("workout_history_id,run_type")
      .eq("exercise_id", meta.exercise_id).in("workout_history_id", ids),
    supabase.from("cardio_recordings").select("workout_history_id,workout_slot,run_type")
      .eq("status", "completed").in("workout_history_id", ids),
  ]);
  const types = new Map<string, Set<string>>();
  function add(id: string | null, type: string | null) {
    if (!id || !type) return;
    const tags = types.get(id) ?? new Set<string>();
    tags.add(type);
    types.set(id, tags);
  }
  for (const r of logged.data ?? []) add(r.workout_history_id, r.run_type);
  for (const r of recorded.data ?? []) {
    if (r.workout_slot?.startsWith(meta.exercise_id + ":") || (!r.workout_slot && meta.exercise_name === "Outdoor Run")) {
      add(r.workout_history_id, r.run_type);
    }
  }
  const sessions = cardio.sessions.map(s => {
    const tags = types.get(s.session_id);
    return { ...s, run_type: tags?.size === 1 ? [...tags][0] : null };
  });
  return { ...payload, cardio: { ...cardio, sessions,
    latest: sessions.find(s => s.session_id === cardio.latest?.session_id) ?? cardio.latest } };
}
