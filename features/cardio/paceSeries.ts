import { legs, type Point } from "./runMetrics";

export type PaceSample = { meters: number; secondsPerKm: number };
const windowMeters = 200;
const strideMeters = 50;

// Both cursors move forward along the same leg. A pause or GPS gap starts a new window.
export function rollingPaceSeries(points: Point[]): PaceSample[][] {
  const series: PaceSample[][] = [];
  for (const leg of legs(points)) {
    const first = leg[0].meters;
    const last = leg[leg.length - 1].meters;
    if (!Number.isFinite(first) || !Number.isFinite(last) || last - first < windowMeters) continue;

    function clockAtDistance() {
      let right = 1;
      return (distance: number) => {
        while (right < leg.length - 1 && leg[right].meters < distance) right++;
        const a = leg[right - 1], b = leg[right];
        if (distance === a.meters) return a.activeMs;
        const fraction = (distance - a.meters) / (b.meters - a.meters);
        return a.activeMs + fraction * (b.activeMs - a.activeMs);
      };
    }
    const startTime = clockAtDistance(), endTime = clockAtDistance();
    const samples: PaceSample[] = [];
    for (let end = first + windowMeters; ; end = Math.min(last, end + strideMeters)) {
      const secondsPerKm = (endTime(end) - startTime(end - windowMeters)) / windowMeters;
      if (Number.isFinite(secondsPerKm) && secondsPerKm > 0) samples.push({ meters: end, secondsPerKm });
      if (end >= last) break;
    }
    if (samples.length) series.push(samples);
  }
  return series;
}
