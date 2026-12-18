import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { matchesMode, readBatches, seriesKey, type ScanMode } from "./experiments";
import type { Trial } from "./validationStats";

// The parent mounts a fresh session on changes to either the user or mode.
export function useScanSeries(userId: string, mode: ScanMode, tester: boolean) {
  const key = seriesKey(userId, mode);
  const consent = seriesKey(userId, "baseline-v1") + ":cloud";
  const [cloud, setCloud] = useState(false);
  const [batches, setBatches] = useState<Trial[][]>([[]]);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setBusy(true);
    Promise.all([AsyncStorage.getItem(key), AsyncStorage.getItem(consent)]).then(([raw, enabled]) => {
      if (!active) return;
      const saved = readBatches(raw, mode);
      setCloud(tester && enabled === "yes");
      setBatches(saved);
      setIndex(saved.length - 1);
      setLoaded(true);
      setError("");
    }).catch(() => {
      if (active) setError("Could not load local scans. Your saved data has been left untouched.");
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [key, consent, mode, tester, reload]);

  async function toggle(enabled: boolean) {
    if (!tester) return;
    setBusy(true);
    try {
      await AsyncStorage.setItem(consent, enabled ? "yes" : "no");
      setCloud(enabled);
      setError("");
    } catch {
      setError("Could not change sync settings.");
    } finally {
      setBusy(false);
    }
  }

  async function persist(next: Trial[][], selection: number) {
    if (!loaded || busy) return;
    setBusy(true);
    try {
      await AsyncStorage.setItem(key, JSON.stringify({ batches: next }));
      setBatches(next);
      setIndex(selection);
      setError("");
    } catch {
      setError("Could not save changes. Retry before leaving this screen.");
    } finally {
      setBusy(false);
    }
  }

  const current = index === batches.length - 1;
  const trials = batches[index];
  function add(trial: Trial) {
    if (!current || !matchesMode(trial.views, mode) || batches.some(batch => batch.some(t => t.time === trial.time))) return;
    return persist([...batches.slice(0, index), [...trials, trial]], index);
  }
  function nextBatch() {
    if (current && trials.length) return persist([...batches, []], index + 1);
  }
  function removeLocal() {
    const remaining = batches.filter((_, i) => i !== index);
    // Removing the newest series must never reopen a historical one for writes.
    if (current) remaining.push([]);
    return persist(remaining, remaining.length - 1);
  }

  return { cloud: cloud && tester, toggle, trials, current, index, count: batches.length,
    busy, loaded, error, add, nextBatch, removeLocal, select: setIndex, retry: () => setReload(n => n + 1) };
}

export type ScanSeries = ReturnType<typeof useScanSeries>;
