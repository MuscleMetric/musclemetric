import type { CardioEntry, Exercise } from "./model";

// Older Coach templates did not store the exercise type. Keep the fallback
// conservative and allow the coach to change the logging mode.
export function cardioExercise(e: Pick<Exercise, "name" | "logging">) {
  return e.logging
    ? e.logging === "cardio"
    : /\b(treadmill|stationary bike|exercise bike|elliptical|stairmaster|rowing machine|indoor (run|cycle|cycling|rowing)|run(ning)?|jogging|cycling)\b/i.test(
        e.name,
      );
}
export function emptyCardio(): CardioEntry {
  return { distance: "", minutes: "", seconds: "" };
}
export function validCardio(c: CardioEntry) {
  if (
    !c ||
    typeof c.distance !== "string" ||
    typeof c.minutes !== "string" ||
    typeof c.seconds !== "string"
  )
    return false;
  const duration = Number(c.minutes) * 60 + Number(c.seconds);
  return (
    (!c.distance || /^(?:\d{1,4}(?:\.\d{1,3})?|\.\d{1,3})$/.test(c.distance)) &&
    /^\d{0,4}$/.test(c.minutes) &&
    /^\d{0,2}$/.test(c.seconds) &&
    +c.seconds < 60 &&
    duration <= 86400 &&
    (+c.distance > 0 || duration > 0)
  );
}
function displayTime(n: number) {
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}
export function cardioText(c: CardioEntry, pace = false) {
  const duration = +c.minutes * 60 + +c.seconds;
  return [
    +c.distance > 0 && Number(c.distance) + " km",
    duration > 0 && displayTime(duration),
    pace &&
      duration > 0 &&
      +c.distance > 0 &&
      displayTime(Math.round(duration / +c.distance)) + " /km",
  ]
    .filter(Boolean)
    .join(" · ");
}
