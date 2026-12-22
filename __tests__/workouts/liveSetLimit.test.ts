import { addSet, swapExercise } from "@/app/features/workouts/live/state/mutators";
import type {
  LiveSetDraft,
  LiveWorkoutDraft,
} from "@/app/features/workouts/hooks/liveWorkoutTypes";

function makeDraft(setCount: number): LiveWorkoutDraft {
  const sets: LiveSetDraft[] = Array.from({ length: setCount }, (_, index) => ({
    setNumber: index + 1,
    dropIndex: 0,
    reps: null,
    weight: null,
    timeSeconds: 60,
    distance: null,
    notes: null,
  }));

  return {
    draftId: "draft",
    userId: "user",
    workoutId: null,
    planWorkoutId: null,
    isPlanWorkout: false,
    source: "quick_start",
    title: "EMOM",
    notes: null,
    imageKey: null,
    headerStats: {
      avgDurationSeconds: null,
      avgTotalVolume: null,
      lastCompletedAt: null,
    },
    goals: [],
    startedAt: "2026-12-22T19:00:00.000Z",
    updatedAt: "2026-12-22T19:00:00.000Z",
    exercises: [
      {
        workoutExerciseId: null,
        exerciseId: "exercise",
        name: "EMOM exercise",
        orderIndex: 0,
        equipment: null,
        type: "timed",
        level: null,
        instructions: null,
        prescription: {
          targetSets: null,
          targetReps: null,
          targetWeight: null,
          targetTimeSeconds: null,
          targetDistance: null,
          notes: null,
          supersetGroup: null,
          supersetIndex: null,
          isDropset: false,
        },
        lastSession: { completedAt: null, sets: [] },
        bestE1rm6m: null,
        bestSet6m: null,
        totalVolumeAllTime: null,
        isDone: false,
        sets,
      },
    ],
    ui: { activeExerciseIndex: 0, activeSetNumber: 20 },
  };
}

test("adds a uniquely numbered set after set 20", () => {
  const next = addSet(makeDraft(20), 0);

  expect(next.exercises[0].sets).toHaveLength(21);
  expect(next.exercises[0].sets.at(-1)?.setNumber).toBe(21);
  expect(new Set(next.exercises[0].sets.map((set) => set.setNumber)).size).toBe(21);
});

test("swapping an exercise preserves sessions with more than 20 sets", () => {
  const next = swapExercise(makeDraft(21), {
    exerciseIndex: 0,
    newExercise: {
      exerciseId: "replacement",
      name: "Replacement",
      equipment: null,
      type: "timed",
      level: null,
      instructions: null,
    },
  });

  expect(next.exercises[0].sets).toHaveLength(21);
  expect(next.exercises[0].sets.at(-1)?.setNumber).toBe(21);
});
