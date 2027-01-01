import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useRef, useState } from "react";
import { alreadySaved, validRows, type Draft } from "./liveModel";
import type { Workspace } from "./model";

// Serialise edits, including the final removal, across unmounts and fast account switches.
let writes = Promise.resolve();
const key = (owner: string) => "coach:live:v1:" + owner;
export function persistDraft(owner: string, draft: Draft | null) {
  const write = writes.then(() =>
    draft
      ? AsyncStorage.setItem(key(owner), JSON.stringify({ owner, draft }))
      : AsyncStorage.removeItem(key(owner)),
  );
  writes = write.catch(() => {});
  return write;
}
export class InvalidDraft extends Error {}
export async function restoreDraft(
  owner: string,
  w: Workspace,
): Promise<Draft | null> {
  await writes;
  const raw = await AsyncStorage.getItem(key(owner));
  if (!raw) return null;
  let decoded: { owner: string; draft: Draft };
  try {
    decoded = JSON.parse(raw);
  } catch {
    throw new InvalidDraft();
  }
  const { owner: savedOwner, draft: d } = decoded ?? {};
  if (
    savedOwner !== owner ||
    !d?.id ||
    !d.client ||
    !Number.isFinite(d.started) ||
    (d.finishAttempt !== undefined && !Number.isFinite(d.finishAttempt)) ||
    typeof d.plan?.title !== "string" ||
    typeof d.note !== "string" ||
    !validRows(d.exercises) ||
    !Array.isArray(d.plan.exercises) ||
    d.plan.exercises.length > d.exercises.length ||
    !Number.isInteger(d.index) ||
    d.index < 0 ||
    d.index >= Math.max(1, d.exercises.length)
  )
    throw new InvalidDraft();
  if (alreadySaved(w, d)) {
    await persistDraft(owner, null);
    return null;
  }
  return d;
}
export function useDraft(owner: string, w?: Workspace) {
  const [draft, set] = useState<Draft | null>(null);
  const [status, statusTo] = useState<
    "loading" | "ready" | "error" | "invalid" | "unsaved"
  >("loading");
  const [attempt, retry] = useState(0);
  const latest = useRef<Promise<void> | null>(null);
  const change = useCallback(
    (next: Draft | null) => {
      set(next);
      const write = persistDraft(owner, next);
      latest.current = write;
      void write.then(
        () => {
          if (latest.current === write) statusTo("ready");
        },
        () => {
          if (latest.current === write) statusTo("unsaved");
        },
      );
    },
    [owner],
  );
  const ready = !!w;
  useEffect(() => {
    if (!ready || !w) return;
    let active = true;
    statusTo("loading");
    void restoreDraft(owner, w).then(
      (value) => {
        if (active) {
          set(value);
          statusTo("ready");
        }
      },
      (e) => {
        if (active) statusTo(e instanceof InvalidDraft ? "invalid" : "error");
      },
    );
    return () => {
      active = false;
    };
    // Reload only when the authorised workspace first becomes available or on manual retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, ready, attempt]);
  return { draft, change, status, latest, retry: () => retry((v) => v + 1) };
}
