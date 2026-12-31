export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2);
export function shift(time: number, days: number) {
  const d = new Date(time);
  d.setDate(d.getDate() + days);
  return d.getTime();
}
export function midnight(time = Date.now()) {
  return new Date(time).setHours(0, 0, 0, 0);
}
export function date(time: number, clock = false) {
  const day = new Date(time);
  return (
    day.toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year:
        day.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    }) + (clock ? " · " + hour(time) : "")
  );
}
export function hour(time: number) {
  return new Date(time).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
export type Goal = {
  milestone?: string;
  reflection?: string;
  id: string;
  title: string;
  start: number;
  value: number;
  target: number;
  unit: string;
  due: number;
  notes: string;
  status: string;
  history: string[];
};
export type Exercise = {
  name: string;
  sets: string;
  reps: string;
  weight: string;
  effort: string;
  tempo: string;
  rest: string;
  cues: string;
  alternative: string;
  progression: string;
};
export type Plan = {
  id: string;
  title: string;
  purpose: string;
  minutes: string;
  warmup: string;
  notes: string;
  finish: string;
  exercises: Exercise[];
};
export type Session = {
  id: string;
  plan: Plan;
  when: number;
  completed?: number;
  historyId?: string;
  seriesId?: string;
  programmeId?: string;
  programme?: string;
  results?: { actual: string; feedback: string }[];
  note?: string;
  reviewed?: boolean;
};
export type Questionnaire = { id: string; title: string; questions: string[] };
export type Check = {
  id: string;
  form: Questionnaire;
  due: number;
  repeat: number;
  answers?: string[];
  reply?: string;
};
export type Client = {
  id: string;
  name: string;
  mode: string;
  status: string;
  focus: string;
  notes: string[];
  goals: Goal[];
  sessions: Session[];
  checks: Check[];
  intake: Questionnaire;
  intakeReview?: boolean;
  removedWhilePending?: boolean;
  answers?: string[];
};
export type Slot = {
  id: string;
  series: string;
  when: number;
  minutes: number;
  service: string;
  location: string;
  client: string;
  state: string;
  cancelled?: boolean;
};
export type ProgrammeTemplate = {
  id: string;
  title: string;
  days: (string | null)[];
  weeks: number;
};
export type Workspace = {
  programmes?: ProgrammeTemplate[];
  version: 2;
  clients: Client[];
  plans: Plan[];
  forms: Questionnaire[];
  slots: Slot[];
  lastSeen?: string;
};
export const blankExercise = (): Exercise => ({
  name: "",
  sets: "3",
  reps: "8–10",
  weight: "",
  effort: "",
  tempo: "",
  rest: "",
  cues: "",
  alternative: "",
  progression: "",
});
export const prescription = (e: Exercise) =>
  [e.sets + " × " + e.reps, e.weight, e.effort].filter(Boolean).join("  ·  ");
export function occurrences(start: number, frequency: string, count: number) {
  if (frequency === "Once") return [start];
  return Array.from({ length: count }, (_, i) => {
    if (frequency !== "Monthly")
      return shift(start, i * (frequency === "Weekly" ? 7 : 14));
    const d = new Date(start),
      day = d.getDate();
    d.setMonth(d.getMonth() + i + 1, 0);
    d.setDate(Math.min(day, d.getDate()));
    return d.getTime();
  });
}
export function schedule(
  w: Workspace,
  slot: Slot,
  dates: number[],
  replaceId?: string,
) {
  if (
    !dates.length ||
    dates.some((t) => !Number.isFinite(t)) ||
    !Number.isInteger(slot.minutes) ||
    slot.minutes < 1
  )
    throw Error("Choose a valid date and duration.");
  if (
    replaceId &&
    (dates.length !== 1 || !w.slots.some((s) => s.id === replaceId))
  )
    throw Error("Change one existing booking at a time.");
  const existing = w.slots.filter((s) => s.id !== replaceId);
  if (slot.state === "Booked") {
    if (
      !slot.client ||
      !w.clients.some((c) => c.id === slot.client && c.status === "Active")
    )
      throw Error("Choose an active client.");
  } else if (slot.client || !["Open", "Blocked"].includes(slot.state)) {
    throw Error("Choose a valid booking type.");
  }
  const added: Slot[] = [];
  for (const when of dates) {
    if (
      [...existing, ...added].some(
        (s) =>
          !s.cancelled &&
          s.when < when + slot.minutes * 60000 &&
          when < s.when + s.minutes * 60000,
      )
    )
      throw Error(
        "The calendar is already booked on " +
          date(when, true) +
          ". Choose another time.",
      );
    added.push({ ...slot, when, id: replaceId || uid() });
  }
  return { ...w, slots: [...existing, ...added] };
}
export function alerts(c: Client) {
  if (c.status === "Pending")
    return [c.answers ? "Review intake" : "Awaiting intake"];
  if (c.status !== "Active") return [];
  const issues: string[] = c.intakeReview ? ["Review intake"] : [];
  const unreviewed = c.sessions.filter((s) => s.completed && !s.reviewed);
  if (
    unreviewed.some((s) => s.results?.some((r) => r.feedback === "Discomfort"))
  )
    issues.push("Discomfort reported");
  else if (unreviewed.length)
    issues.push(
      unreviewed.length +
        " workout" +
        (unreviewed.length === 1 ? "" : "s") +
        " to review",
    );
  if (c.checks.some((k) => k.answers && !k.reply))
    issues.push("Check-in received");
  if (c.checks.some((k) => !k.answers && k.due < midnight()))
    issues.push("Check-in overdue");
  if (c.goals.some((g) => g.status === "Active" && g.due < midnight()))
    issues.push("Goal review due");
  return issues;
}
export function newClient(
  name: string,
  mode: string,
  focus: string,
  intake: Questionnaire,
): Client {
  return {
    id: uid(),
    name,
    mode,
    focus,
    intake,
    status: "Pending",
    notes: [],
    sessions: [],
    checks: [],
    goals: [],
  };
}

// Keep the original weekday even when a response arrives several weeks late.
export function nextCheckDue(
  due: number,
  interval: number,
  today = midnight(),
) {
  if (!Number.isInteger(interval) || interval < 1)
    throw Error("Choose a valid check-in interval.");
  const days = (time: number) => {
    const d = new Date(time);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
  };
  const periods = Math.max(
    1,
    Math.floor((days(today) - days(due)) / interval) + 1,
  );
  return shift(due, periods * interval);
}

// Archive the relationship and release future time in the same revision.
// The client ID, intake, completed work and Personal account stay intact.
export function removeClient(
  w: Workspace,
  client: Client,
  now = Date.now(),
): Workspace {
  return {
    ...w,
    clients: w.clients.map((c) =>
      c.id === client.id
        ? {
            ...c,
            status: "Former",
            removedWhilePending: c.status === "Pending",
          }
        : c,
    ),
    slots: w.slots.map((s) =>
      s.client === client.id && s.when >= now && !s.cancelled
        ? { ...s, cancelled: true }
        : s,
    ),
  };
}
