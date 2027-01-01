import { cardioExercise, cardioText, emptyCardio, validCardio } from "./cardio";
import { recordVisit, type AllowanceChoice } from "./allowance";
import {
  uid,
  type Exercise,
  type LiveExercise,
  type LiveSet,
  type Plan,
  type Session,
  type Workspace,
} from "./model";

export type Draft = {
  id: string;
  client: string;
  slotId?: string;
  bookedFor?: number;
  bookingMinutes?: number;
  finishAttempt?: number;
  allowanceChoice?: AllowanceChoice;
  assignment?: string;
  started: number;
  plan: Plan;
  exercises: LiveExercise[];
  index: number;
  note: string;
};
export type StartRequest = {
  client?: string;
  id?: string;
  assignment?: string;
};

export function initialExercise(target: Exercise): LiveExercise {
  // A range, duration or other unit stays visible in the prescription. Never guess actual values.
  const weight =
    target.weight
      ?.trim()
      .replace(",", ".")
      .match(/^(\d+(?:\.\d+)?)\s*(?:kg)?$/i)?.[1] ?? "";
  const reps = /^\d+$/.test(target.reps) ? target.reps : "";
  const cardio = cardioExercise(target);
  const count =
    cardio && !target.logging && target.sets === "3" && target.reps === "8–10"
      ? 1
      : Number(target.sets);
  return {
    target:
      cardio && !target.logging
        ? { ...target, logging: "cardio", sets: String(count) }
        : target,
    note: "",
    sets: Array.from(
      {
        length:
          Number.isInteger(count) && count >= 1 && count <= 100 ? count : 1,
      },
      () =>
        cardio
          ? { weight: "", reps: "", done: false, cardio: emptyCardio() }
          : { weight, reps, done: false },
    ),
  };
}
export function validSet(s: LiveSet) {
  if (s.cardio !== undefined)
    return s.weight === "" && s.reps === "" && validCardio(s.cardio);
  return (
    (s.weight === "" || /^\d+(?:\.\d+)?$/.test(s.weight)) &&
    /^\d+$/.test(s.reps) &&
    Number(s.reps) > 0
  );
}
export function setText(s: LiveSet) {
  if (s.cardio) return cardioText(s.cardio);
  return s.weight !== "" ? s.weight + " kg × " + s.reps : s.reps + " reps";
}
export function totals(rows: LiveExercise[]) {
  let count = 0,
    done = 0,
    kg = 0;
  for (const row of rows)
    for (const set of row.sets) {
      count++;
      if (set.done) {
        done++;
        if (!set.cardio) kg += Number(set.weight) * Number(set.reps);
      }
    }
  return { count, done, kg: Math.round(kg * 100) / 100 };
}
export function source(w: Workspace, { client, id, assignment }: StartRequest) {
  const c = w.clients.find((item) => item.id === client);
  if (c?.status !== "Active")
    throw Error("Start a session with an active client.");
  const slot = w.slots.find((s) => s.id === id);
  if (
    id &&
    (!slot ||
      slot.state !== "Booked" ||
      slot.client !== client ||
      slot.attendedAt ||
      slot.noShowAt ||
      slot.sessionId ||
      slot.cancelled)
  )
    throw Error("This appointment is no longer available.");
  const session = c.sessions.find((s) => s.id === assignment);
  if (assignment && (!session || session.completed))
    throw Error("This workout is no longer available.");
  return { c, slot, session };
}
export function startDraft(
  w: Workspace,
  request: StartRequest,
  started = Date.now(),
): Draft {
  const { c, slot, session } = source(w, request);
  const plan = session?.plan ?? {
    id: uid(),
    title: "Quick Start",
    minutes: "",
    purpose: "",
    notes: "",
    warmup: "",
    finish: "",
    exercises: [],
  };
  return {
    id: uid(),
    client: c.id,
    slotId: slot?.id,
    bookedFor: slot?.when,
    bookingMinutes: slot?.minutes,
    assignment: session?.id,
    started,
    plan,
    index: 0,
    note: "",
    exercises: plan.exercises.map(initialExercise),
  };
}
export function alreadySaved(w: Workspace, d: Draft) {
  return w.clients.some((c) => c.sessions.some((s) => s.live?.id === d.id));
}
export function checkDraft(w: Workspace, d: Draft) {
  const ref = source(w, {
    client: d.client,
    id: d.slotId,
    assignment: d.assignment,
  });
  if (
    ref.slot &&
    (ref.slot.when !== d.bookedFor || ref.slot.minutes !== d.bookingMinutes)
  )
    throw Error("This booking has moved. Review the changes before saving.");
  if (ref.session && ref.session.plan.id !== d.plan.id)
    throw Error("The assigned workout changed during coaching.");
  return ref;
}
export function completeDraft(
  w: Workspace,
  d: Draft,
  now = Date.now(),
): Workspace {
  if (alreadySaved(w, d)) return w;
  const { c, session, slot } = checkDraft(w, d);
  if (!totals(d.exercises).done)
    throw Error("Complete at least one set to save this workout.");
  const exercises = d.exercises.map((e) => ({
    ...e,
    sets: e.sets.filter((s) => s.done),
  }));
  if (exercises.some((e) => e.sets.some((s) => !validSet(s))))
    throw Error("Check the entries on completed sets.");
  const finished = d.finishAttempt ?? now;
  const seconds = Math.max(0, Math.floor((finished - d.started) / 1000));
  // Keep the prescribed workout untouched. Additions belong to this performance only.
  const plan = d.assignment
    ? d.plan
    : {
        ...d.plan,
        minutes: String(Math.max(1, Math.round(seconds / 60))),
        exercises: exercises.map((e) => e.target),
      };
  const saved: Session = {
    ...session,
    id: session?.id ?? d.id,
    when: session?.when ?? d.started,
    live: {
      id: d.id,
      slotId: d.slotId,
      started: d.started,
      seconds,
      exercises,
    },
    completed: finished,
    reviewed: true,
    plan,
    note: d.note.trim(),
    results: plan.exercises.map((_, i) => {
      const sets = exercises[i].sets;
      return {
        actual: sets.map(setText).join(" · ") || "Skipped",
        feedback: sets.length ? "Coached" : "Skipped",
      };
    }),
  };
  return {
    ...w,
    clients: w.clients.map((x) =>
      x.id === c.id
        ? {
            ...recordVisit(
              x,
              slot ? "booking:" + slot.id : "live:" + d.id,
              finished,
              d.allowanceChoice,
            ),
            sessions: session
              ? x.sessions.map((s) => (s.id === session.id ? saved : s))
              : [saved, ...x.sessions],
          }
        : x,
    ),
    slots: w.slots.map((s) =>
      s.id === slot?.id
        ? { ...s, attendedAt: finished, sessionId: saved.id }
        : s,
    ),
  };
}
export function validRows(rows: LiveExercise[]) {
  return (
    Array.isArray(rows) &&
    rows.every(
      (row) =>
        typeof row?.target?.name === "string" &&
        typeof row.note === "string" &&
        Array.isArray(row.sets) &&
        row.sets.every(
          (s: LiveSet) =>
            typeof s?.weight === "string" &&
            typeof s.reps === "string" &&
            typeof s.done === "boolean" &&
            (s.cardio === undefined ||
              (typeof s.cardio?.distance === "string" &&
                typeof s.cardio.minutes === "string" &&
                typeof s.cardio.seconds === "string")) &&
            (row.target.logging !== "cardio" || !!s.cardio) &&
            (!s.done || validSet(s)),
        ),
    )
  );
}
