// Test-only records for historical data, assignment and review scenarios.
import { createWorkspace } from "@/features/coach/workspace";
import {
  blankExercise,
  midnight,
  newClient,
  shift,
  type Workspace,
} from "@/features/coach/model";

export function seed(): Workspace {
  const w = createWorkspace("MuscleMetric");
  const [intake, check] = w.forms;
  const plan = {
    id: "upper",
    title: "Upper strength",
    purpose: "Strength",
    minutes: "45",
    warmup: "",
    finish: "",
    notes: "",
    exercises: [
      { ...blankExercise(), name: "Assisted pull-up", sets: "4", reps: "6" },
      { ...blankExercise(), name: "Row" },
    ],
  };
  w.plans = [plan, { ...plan, id: "second", title: "Second workout" }];
  w.programmes = [
    {
      id: "block",
      title: "Strength foundations",
      weeks: 4,
      days: [plan.id, null, plan.id, null, plan.id, null, null],
    },
  ];
  const c = newClient("Maya Bennett", "Hybrid", "Strength", intake);
  c.status = "Active";
  c.answers = ["Strength", "None"];
  c.goals = [
    {
      id: "goal",
      title: "Assisted pull-up",
      unit: "kg assistance",
      start: 25,
      value: 10,
      target: 0,
      status: "Active",
      notes: "",
      history: [],
      due: shift(midnight(), 14),
    },
  ];
  c.checks = [
    { id: "check", due: shift(midnight(), 7), repeat: 7, form: check },
  ];
  c.sessions = [
    {
      id: "session",
      plan,
      when: midnight(),
      completed: Date.now(),
      results: [
        { actual: "2 sets", feedback: "Discomfort" },
        { actual: "3 sets", feedback: "About right" },
      ],
    },
  ];
  const pending = newClient("Sam Brooks", "Online", "Strength", intake);
  pending.answers = ["Strength", "None"];
  w.clients.push(c, pending);
  w.slots.push({
    id: "slot",
    series: "solo",
    client: c.id,
    state: "Booked",
    when: shift(midnight(), 1),
    service: "PT session",
    minutes: 60,
    location: "Studio",
  });
  return w;
}
