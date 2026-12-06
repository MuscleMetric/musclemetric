import type { CardioAnalytics, DeepAnalyticsPayload } from "../types";
import { cardioDistance, cardioPace, cardioTime, positiveNumber } from "./cardioFormat";

export function strengthHeadline(data: DeepAnalyticsPayload) {
  const current = data.cards?.current;
  const set = current?.top_set;
  if (!current || !set) return null;
  const display = set.weight_kg + " kg × " + set.reps;
  if (data.charts.progress_over_time?.length === 1) return "Your baseline · " + display;
  const previous = data.charts.weight_vs_reps.filter(p => p.weight_kg === set.weight_kg &&
    Date.parse(p.completed_at) < Date.parse(current.completed_at));
  const priorTime = Math.max(...previous.map(p => Date.parse(p.completed_at)));
  const priorReps = Math.max(...previous.filter(p => Date.parse(p.completed_at) === priorTime).map(p => p.reps));
  const samples = data.charts.weight_vs_reps;
  const completePrior = samples.length < 30 || samples.some(p => Date.parse(p.completed_at) < priorTime);
  if (completePrior && Number.isFinite(priorReps) && set.reps > priorReps) {
    const gain = set.reps - priorReps;
    return gain + " more " + (gain === 1 ? "rep" : "reps") + " at " + set.weight_kg + " kg · " + display;
  }
  return "Latest top set · " + display;
}

export function cardioHeadline(data: CardioAnalytics) {
  const latest = data.latest;
  if (!latest) return data.session_count + " sessions logged";
  const km = positiveNumber(latest.distance_km);
  const pace = positiveNumber(latest.pace_seconds_per_km);
  const type = latest.run_type;
  if (type === "tempo" && pace && km) {
    const prior = [...data.sessions].reverse().find(s => {
      const distance = positiveNumber(s.distance_km);
      return s.run_type === type && Date.parse(s.completed_at) < Date.parse(latest.completed_at) &&
        distance && Math.abs(distance - km) <= km * 0.1 && positiveNumber(s.pace_seconds_per_km);
    });
    const gain = prior ? Math.round(Number(prior.pace_seconds_per_km) - pace) : 0;
    if (gain > 0) return gain + " sec/km faster than your previous similar-distance tempo · " + cardioPace(pace);
  }
  if (km && data.session_count > 1 && km === Number(data.longest_distance_km)) return "Your longest distance in the last year · " + cardioDistance(km);
  if (type === "easy" && km) return cardioDistance(km) + " added to your running distance that week";
  const result = [km ? cardioDistance(km) : null, positiveNumber(latest.duration_seconds) ? cardioTime(latest.duration_seconds) : null].filter(Boolean).join(" · ");
  const label = type === "long_run" ? "Long run logged" : "Latest session";
  return (data.session_count === 1 ? "Your baseline" : label) + (result ? " · " + result : "");
}
