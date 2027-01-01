import { validCardio } from "./cardio";
import { validRows } from "./liveModel";
import type { Workspace, Plan, Questionnaire } from "./model";

// Guard the persisted v2 document before mounting any screens. A failed read
// must never turn into a new workspace that replaces previously saved data.
function validPlan(plan: Plan) {
  return (
    !!plan &&
    typeof plan.title === "string" &&
    Array.isArray(plan.exercises) &&
    plan.exercises.every(
      (e) =>
        typeof e?.name === "string" &&
        (e.logging === undefined ||
          e.logging === "cardio" ||
          e.logging === "strength") &&
        (e.cardioTarget === undefined || validCardio(e.cardioTarget)),
    )
  );
}
function validForm(form: Questionnaire) {
  return (
    !!form &&
    typeof form.title === "string" &&
    Array.isArray(form.questions) &&
    form.questions.every((q) => typeof q === "string")
  );
}
export function validateWorkspace(w: Workspace) {
  const valid =
    Array.isArray(w.clients) &&
    w.clients.filter((c) => c?.id === "self").length === 1 &&
    new Set(w.clients.map((c) => c?.id)).size === w.clients.length &&
    w.clients.every(
      (c) =>
        c?.id &&
        typeof c.name === "string" &&
        validForm(c.intake) &&
        (c.sessionLedger === undefined ||
          (Array.isArray(c.sessionLedger) &&
            c.sessionLedger.every(
              (e) =>
                typeof e?.id === "string" &&
                Number.isFinite(e.at) &&
                Number.isInteger(e.delta) &&
                Math.abs(e.delta) <= 999 &&
                typeof e.reason === "string" &&
                (e.ref === undefined ||
                  (typeof e.ref === "string" && Math.abs(e.delta) <= 1)),
            ) &&
            new Set(c.sessionLedger.map((e) => e.id)).size ===
              c.sessionLedger.length)) &&
        Array.isArray(c.notes) &&
        Array.isArray(c.goals) &&
        c.goals.every((g) => Array.isArray(g?.history)) &&
        Array.isArray(c.checks) &&
        c.checks.every((k) => validForm(k?.form)) &&
        Array.isArray(c.sessions) &&
        c.sessions.every(
          (s) =>
            validPlan(s?.plan) &&
            (s.live === undefined ||
              (!!s.live?.id &&
                Number.isFinite(s.live.started) &&
                Number.isFinite(s.live.seconds) &&
                validRows(s.live.exercises))) &&
            (!s.results ||
              (Array.isArray(s.results) &&
                s.results.length === s.plan.exercises.length)),
        ),
    ) &&
    (w.coachFavourites === undefined ||
      (Array.isArray(w.coachFavourites) &&
        w.coachFavourites.every((id) => typeof id === "string"))) &&
    (w.coachExercises === undefined ||
      (Array.isArray(w.coachExercises) &&
        w.coachExercises.every(
          (e) =>
            typeof e?.name === "string" &&
            typeof e.catalogueId === "string" &&
            typeof e.sets === "string" &&
            typeof e.reps === "string" &&
            (e.equipment === undefined || typeof e.equipment === "string") &&
            (e.muscles === undefined ||
              (Array.isArray(e.muscles) &&
                e.muscles.every((m) => typeof m === "string"))),
        ))) &&
    Array.isArray(w.plans) &&
    w.plans.every(validPlan) &&
    Array.isArray(w.forms) &&
    w.forms.length > 0 &&
    w.forms.every(validForm) &&
    Array.isArray(w.slots) &&
    w.slots.every(
      (s) =>
        s?.id &&
        Number.isFinite(s.when) &&
        (s.attendedAt === undefined || Number.isFinite(s.attendedAt)) &&
        (s.noShowAt === undefined ||
          (Number.isFinite(s.noShowAt) && !s.attendedAt)) &&
        Number.isInteger(s.minutes) &&
        s.minutes > 0 &&
        (s.state === "Booked"
          ? w.clients.some((c) => c.id === s.client)
          : !s.client && ["Blocked", "Open"].includes(s.state)),
    ) &&
    (w.programmes === undefined ||
      (Array.isArray(w.programmes) &&
        w.programmes.every((t) => Array.isArray(t?.days))));
  if (!valid)
    throw Error(
      "Your Coach data is incomplete. Nothing was replaced. Retry or return to Personal.",
    );
}
