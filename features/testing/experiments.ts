import type { BodyView } from "./estimates";
import type { Trial } from "./validationStats";

export const scanModes = {
  "combined-v1": { label: "Combined", breathing: true, sections: true },
  "breathing-v1": { label: "Breathing", breathing: true, sections: false },
  "sections-v1": { label: "Sections", breathing: false, sections: true },
  "baseline-v1": { label: "Baseline", breathing: false, sections: false },
} as const;
export type ScanMode = keyof typeof scanModes;
export const modeIds = Object.keys(scanModes) as ScanMode[];
export const batchSize = 10;

export function seriesKey(userId: string, mode: ScanMode) {
  // Preserve the original on-device baseline key and its opt-in flag.
  return "testing:lidar:" + mode.replace("-v", ":v") + ":" + userId;
}

export function matchesMode(views: BodyView[], mode: ScanMode) {
  return Array.isArray(views) && views.length === 4 && views.every(view =>
    view && (view.algorithm ?? "baseline-v1") === mode &&
    [view.waist, view.hip].every(value => value === null || (Number.isFinite(value) && value > 0))
  );
}

// Each series keeps the first scan's original timestamp as its cloud ID.
// Never split a pre-existing series or move an observation between modes.
export function readBatches(raw: string | null, mode: ScanMode): Trial[][] {
  if (!raw) return [[]];
  const data = JSON.parse(raw);
  const batches = Array.isArray(data) ? [data] : data?.batches;
  const seen = new Set<number>();
  if (!Array.isArray(batches) || !batches.length || batches.some((batch: Trial[], index: number) =>
    !Array.isArray(batch) || (!batch.length && index !== batches.length - 1) || batch.some(trial => {
      if (!Number.isSafeInteger(trial?.time) || seen.has(trial.time) || !matchesMode(trial.views, mode)) return true;
      seen.add(trial.time);
      return false;
    })
  )) throw Error("Invalid local scan series");
  return batches;
}

export type Scanner = {
  scan(): Promise<BodyView[] | null>;
  scanWithMode?(mode: ScanMode): Promise<BodyView[] | null>;
};

export async function capture(scanner: Scanner, mode: ScanMode) {
  if (!scanner.scanWithMode && mode !== "baseline-v1") {
    throw Error("Rebuild the iOS Testing app to use this mode.");
  }
  const views = scanner.scanWithMode ? await scanner.scanWithMode(mode) : await scanner.scan();
  if (!views) return null;
  if (!matchesMode(views, mode)) throw Error("The scanner returned an unexpected mode or incomplete set of views.");
  return { time: Date.now(), views };
}
