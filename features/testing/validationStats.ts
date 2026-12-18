import { analyseSite, type BodyView, type Site } from "./estimates";

export type Trial = { time: number; views: BodyView[] };

export function stats(values: number[]) {
  const n = values.length;
  if (!n) return null;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(values.reduce((sum, x) => sum + (x - mean) ** 2, 0) / (n - 1)) : null;
  return { n, mean, sd, min: Math.min(...values), max: Math.max(...values),
    mdc95: sd === null ? null : 1.96 * Math.SQRT2 * sd };
}

export function summarize(trials: Trial[], site: Site, tape?: number) {
  const girths: number[] = [], widths: number[] = [], depths: number[] = [], levels: number[] = [];
  for (const { views } of trials) {
    const level = views[0]?.levels?.[site];
    if (level != null) levels.push(level * 100);
    const { preciseCm } = analyseSite(views, site);
    if (preciseCm == null) continue;
    girths.push(preciseCm);
    widths.push((views[0][site]! + views[2][site]!) * 50);
    depths.push((views[1][site]! + views[3][site]!) * 50);
  }
  return { girth: stats(girths), width: stats(widths), depth: stats(depths), level: stats(levels),
    mae: tape && tape > 0 ? stats(girths.map(x => Math.abs(x - tape)))?.mean : undefined };
}

export function uploadTrial({ time, views }: Trial) {
  return {
    time, views,
    waist: analyseSite(views, "waist").preciseCm,
    hip: analyseSite(views, "hip").preciseCm,
    retries: views.reduce((sum, view) => sum + (view.retries?.length ?? 0), 0),
  };
}

export function acceptedBreath(view: BodyView, site: Site) {
  const i = view.acceptedAttempts?.[site];
  return i == null ? undefined : view.attempts?.[i]?.breath;
}

// Use the same subset of scans for every column. In particular a failed
// pre-cue estimate must not improve its own SD by dropping a difficult scan
// from just one column. These controls do not change the reported result.
export function pairedSummary(trials: Trial[], site: Site, tape?: number) {
  const free: number[] = [], centre: number[] = [], selected: number[] = [];
  const mode = trials[0]?.views[0]?.algorithm;
  const breath = mode === "combined-v1" || mode === "breathing-v1";
  const sections = mode === "combined-v1" || mode === "sections-v1";
  if (!breath && !sections) return null;
  for (const { views } of trials) {
    if (views.some(v => v.algorithm !== mode)) continue;
    const result = analyseSite(views, site).preciseCm;
    if (result == null) continue;
    const control = (value: (v: BodyView) => number | null | undefined) =>
      analyseSite(views.map(v => ({ waist: null, hip: null, [site]: value(v) ?? null })), site).preciseCm;
    const before = breath ? control(v => acceptedBreath(v, site)?.beforeCue?.[site]) : null;
    const anchor = sections ? control(v => v.sections?.[site].anchorMetres) : result;
    if ((breath && before == null) || anchor == null) continue;
    if (before != null) free.push(before);
    centre.push(anchor);
    if (sections) selected.push(result);
  }
  function compare(label: string, values: number[]) {
    const summary = stats(values);
    if (!summary) return [];
    return [{ label, ...summary,
      mae: tape && tape > 0 ? stats(values.map(x => Math.abs(x - tape)))?.mean : undefined }];
  }
  return [
    ...compare("Before cue", free),
    ...compare(breath ? "After cue" : "Original line", centre),
    ...compare("Selected line", selected),
  ];
}
