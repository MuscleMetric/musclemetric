import { adjust, balance, markAttendance } from "@/features/coach/allowance";
import {
  completeDraft,
  initialExercise,
  startDraft,
} from "@/features/coach/liveModel";
import {
  removeClient,
  schedule,
  shift,
  type Workspace,
} from "@/features/coach/model";
import { validateWorkspace } from "@/features/coach/validate";
import { seed } from "@/test-support/coach";

function booked(sessions = 3) {
  const w = seed();
  w.slots[0].when = shift(Date.now(), -1);
  if (sessions)
    w.clients[1] = adjust(w.clients[1], sessions, "Initial allocation");
  return w;
}

const summary = (w: Workspace) => balance(w, w.clients[1]);

function reopen(w: Workspace): Workspace {
  const saved = JSON.parse(JSON.stringify(w));
  validateWorkspace(saved);
  return saved;
}

function workout(w: Workspace, id?: string) {
  const draft = startDraft(w, { client: w.clients[1].id, id });
  const exercise = initialExercise(w.plans[0].exercises[0]);
  exercise.sets[0].done = true;
  draft.exercises.push(exercise);
  return draft;
}

describe("Coach sessions remaining", () => {
  it("never debits or refunds attendance that predates the first grant", () => {
    const past = markAttendance(booked(0), "slot", "attended");
    expect(summary(past).tracked).toBe(false);
    past.clients[1] = adjust(past.clients[1], 4, "");
    expect(summary(past)).toMatchObject({ tracked: true, remaining: 4 });
    expect(
      summary(markAttendance(reopen(past), "slot", "undo")).remaining,
    ).toBe(4);
  });

  it("requires whole sessions, a reason for corrections and sufficient balance", () => {
    const c = booked().clients[1];
    for (const amount of [0, 1.5, -0.5, NaN, Infinity, 1000, -4]) {
      expect(() => adjust(c, amount, "Correction")).toThrow();
    }
    expect(() => adjust(c, -1, "  ")).toThrow();
    const corrected = adjust(c, -1, "Duplicate grant");
    expect(corrected.sessionLedger?.[0]).toMatchObject({
      delta: -1,
      reason: "Duplicate grant",
      at: expect.any(Number),
    });
    expect(corrected.sessionLedger?.slice(1)).toEqual(c.sessionLedger);
  });

  it("reserves past and future bookings once, transfers holds and releases cancellations", () => {
    const w = booked();
    const next = schedule(w, w.slots[0], [shift(Date.now(), 1)]);
    expect(summary(next)).toMatchObject({
      remaining: 3,
      reserved: 2,
      available: 1,
    });
    expect(balance(next, next.clients[0]).reserved).toBe(0);
    const later = next.slots[1];
    const moved = schedule(next, later, [shift(later.when, 3)], later.id);
    expect(summary(moved)).toEqual(summary(next));
    moved.slots[1].cancelled = true;
    expect(summary(moved)).toMatchObject({
      remaining: 3,
      reserved: 1,
      available: 2,
    });
    moved.slots[0].cancelled = true;
    expect(() => markAttendance(moved, "slot", "attended")).toThrow();
    expect(() => markAttendance(moved, "slot", "no-show")).toThrow();
  });

  it("refuses to infer an outcome before the appointment starts", () => {
    const w = seed();
    expect(() => markAttendance(w, "slot", "attended")).toThrow();
    expect(() => markAttendance(w, "slot", "no-show")).toThrow();
  });

  it("corrects an attended appointment without losing history or inventing a workout", () => {
    const original = booked(1);
    const attended = reopen(markAttendance(original, "slot", "attended"));
    expect(summary(attended)).toMatchObject({ remaining: 0, reserved: 0 });
    expect(attended.clients[1].sessions).toEqual(original.clients[1].sessions);
    expect(attended.clients[0]).toEqual(original.clients[0]);
    expect(() =>
      markAttendance(attended, "slot", "attended", "owed"),
    ).toThrow();
    const restored = markAttendance(attended, "slot", "undo");
    expect(summary(restored)).toEqual(summary(original));
    expect(() => markAttendance(restored, "slot", "undo")).toThrow();
    const repeated = reopen(markAttendance(restored, "slot", "attended"));
    expect(
      repeated.clients[1].sessionLedger?.map((entry) => entry.delta),
    ).toEqual([-1, 1, -1, 1]);
    expect(summary(markAttendance(repeated, "slot", "undo")).remaining).toBe(1);
  });

  it("a no-show releases the reservation and invalidates an older live draft", () => {
    const w = booked(1);
    const draft = workout(w, "slot");
    const missed = reopen(markAttendance(w, "slot", "no-show"));
    expect(missed.slots[0].noShowAt).toEqual(expect.any(Number));
    expect(missed.slots[0].attendedAt).toBeUndefined();
    expect(summary(missed)).toMatchObject({
      remaining: 1,
      reserved: 0,
      available: 1,
    });
    expect(() => completeDraft(missed, draft)).toThrow();
    expect(summary(markAttendance(missed, "slot", "undo"))).toEqual(summary(w));
  });

  it("keeps prior attendance and allowance history when removing a client", () => {
    const w = booked();
    const next = schedule(w, w.slots[0], [shift(Date.now(), 1)]);
    const attended = markAttendance(next, "slot", "attended");
    const former = reopen(removeClient(attended, attended.clients[1]));
    expect(summary(former)).toMatchObject({ remaining: 2, reserved: 0 });
    expect(former.clients[1].sessionLedger).toEqual(
      attended.clients[1].sessionLedger,
    );
    expect(former.slots[0]).toEqual(attended.slots[0]);
  });

  it.each(["owed", "complimentary"] as const)(
    "requires an explicit %s choice at zero and reverses only the debit applied",
    (choice) => {
      const w = booked(1);
      w.clients[1] = adjust(w.clients[1], -1, "Correction");
      expect(() => markAttendance(w, "slot", "attended")).toThrow();
      const done = reopen(markAttendance(w, "slot", "attended", choice));
      expect(summary(done).remaining).toBe(choice === "owed" ? -1 : 0);
      expect(summary(markAttendance(done, "slot", "undo")).remaining).toBe(0);
    },
  );

  it.each(["slot", undefined])(
    "one live save consumes one session across retries (booking %s)",
    (id) => {
      const w = booked();
      const draft = workout(w, id);
      const done = reopen(completeDraft(w, draft));
      expect(summary(done)).toMatchObject({
        remaining: 2,
        reserved: id ? 0 : 1,
      });
      expect(
        done.clients[1].sessions.filter((s) => s.live?.id === draft.id),
      ).toHaveLength(1);
      expect(completeDraft(done, draft)).toEqual(done);
      expect(summary(w).remaining).toBe(3);
    },
  );

  it("requires a choice before saving unscheduled work at zero and keeps it separate from bookings", () => {
    const w = markAttendance(booked(1), "slot", "attended");
    const draft = workout(w);
    expect(() => completeDraft(w, draft)).toThrow();
    const result = reopen(
      completeDraft(w, { ...draft, allowanceChoice: "complimentary" }),
    );
    expect(result.slots).toEqual(w.slots);
    expect(summary(result).remaining).toBe(0);
    expect(
      summary(completeDraft(w, { ...draft, allowanceChoice: "owed" }))
        .remaining,
    ).toBe(-1);
  });

  it("preserves the linked workout and refunds only its debit after another complimentary visit", () => {
    const w = booked(1);
    const draft = workout(w, "slot");
    const attended = completeDraft(w, draft);
    const later = completeDraft(attended, {
      ...workout(attended),
      allowanceChoice: "complimentary",
    });
    const corrected = reopen(markAttendance(later, "slot", "undo"));
    expect(summary(corrected)).toEqual(summary(w));
    expect(corrected.clients[1].sessions).toEqual(later.clients[1].sessions);
    expect(corrected.slots[0].sessionId).toBe(draft.id);
    expect(completeDraft(corrected, draft)).toEqual(corrected);
    expect(() => workout(corrected, "slot")).toThrow();
    const rechecked = markAttendance(corrected, "slot", "attended");
    expect(summary(rechecked)).toEqual(summary(later));
  });

  it("rejects a corrupt ledger instead of calculating incorrect balances", () => {
    const w = booked();
    w.clients[1].sessionLedger![0].delta = 1.5;
    expect(() => validateWorkspace(w)).toThrow();
  });
});
