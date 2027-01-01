import Storage from "@react-native-async-storage/async-storage";
import type { LiveActivityState } from "expo-live-activity";
import { useEffect, useMemo, useRef } from "react";
import { Platform } from "react-native";
import type { Draft } from "./liveModel";
import type { Client } from "./model";

// Only retain the native ID. No name, workout data or account ID in the link or cache.
const activityKey = "coach:activity:v1";
const ended = { title: "Coach" };
type Activity = typeof import("expo-live-activity");
function activityAPI(): Activity {
  // Load only for an iOS session or an existing native ID.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("expo-live-activity");
}

// Serialize the iOS ID across rapid draft changes, unmounts and account switches.
// A disabled or unavailable widget must never block logging or saving.
let pending = Promise.resolve();
function enqueue(task: () => Promise<void>) {
  pending = pending.then(task).catch(() => {});
  return pending;
}

// iOS can keep an activity alive after an interrupted app process.
async function retirePrevious() {
  const id = await Storage.getItem(activityKey);
  if (!id) return;
  const activity = activityAPI();
  try {
    activity.stopActivity(id, ended);
  } catch {
    // Already dismissed by the coach or the system.
  }
  await Storage.removeItem(activityKey);
}

export function clearCoachActivity() {
  if (Platform.OS === "ios") return enqueue(retirePrevious);
  return Promise.resolve();
}

export function useCoachActivity(
  owner: string,
  draft: Draft | null,
  client: Client | undefined,
  ready: boolean,
): void {
  const session =
    ready &&
    owner &&
    draft &&
    client?.id === draft.client &&
    client.status === "Active" &&
    !draft.finishAttempt
      ? draft.id
      : null;
  const row = draft?.exercises[draft.index];
  const first = client?.name.trim().split(/\s+/)[0];
  const title = first ? "Coach · " + first.slice(0, 64) : "Coach";
  const exercise =
    row?.target.name.replace(/\s+/g, " ").trim().slice(0, 120) || "Quick Start";
  const done = row?.sets.filter((s) => s.done).length ?? 0;
  const unit =
    (row?.sets[0]?.cardio ? "interval" : "set") +
    (row?.sets.length === 1 ? "" : "s");
  const progress = row
    ? done + " of " + row.sets.length + " " + unit + " complete"
    : "Choose an exercise";
  const started = draft?.started;
  const state = useMemo<LiveActivityState>(
    () => ({
      title,
      subtitle: exercise + "\n" + progress,
      progressBar: { date: started },
    }),
    [title, exercise, progress, started],
  );
  const latest = useRef(state);
  const running = useRef<{ id: string; api: Activity } | null>(null);

  useEffect(() => {
    latest.current = state;
    const current = running.current;
    if (session && current) {
      try {
        current.api.updateActivity(current.id, state);
      } catch {
        // Respect dismissal. Do not recreate a widget on each edit.
      }
    }
  }, [state, session]);

  useEffect(() => {
    if (Platform.OS !== "ios") return;
    let cancelled = false;
    void enqueue(async () => {
      if (cancelled) return;
      await retirePrevious();
      if (cancelled || !session) return;
      const api = activityAPI();
      const id = api.startActivity(latest.current, { deepLinkUrl: "coach" });
      if (!id) return;
      running.current = { id, api };
      await Storage.setItem(activityKey, id);
    });
    return () => {
      cancelled = true;
      const current = running.current;
      running.current = null;
      if (!current) return;
      try {
        current.api.stopActivity(current.id, ended);
      } catch {
        // Activity may already be gone.
      }
      void enqueue(() => Storage.removeItem(activityKey));
    };
  }, [owner, session]);
}
