import { createWorkspace } from "@/features/coach/workspace";
import { seed } from "@/test-support/coach";
import {
  alerts,
  date,
  midnight,
  newClient,
  occurrences,
  schedule,
  shift,
} from "@/features/coach/model";
import type { Slot, Workspace } from "@/features/coach/model";

describe("private Coach demo", () => {
  it("labels dates outside this year unambiguously", () => {
    const year = new Date().getFullYear();
    expect(date(new Date(year + 1, 0, 1).getTime(), true)).toContain(
      String(year + 1),
    );
    expect(date(new Date(year - 1, 11, 31).getTime())).toContain(
      String(year - 1),
    );
    expect(date(Date.now())).not.toContain(String(year));
  });

  it("starts with only the active account and blank form templates", () => {
    const w = createWorkspace("MuscleMetric");
    expect(w.clients).toEqual([
      expect.objectContaining({
        id: "self",
        name: "MuscleMetric",
        status: "Active",
        sessions: [],
        goals: [],
        notes: [],
        checks: [],
      }),
    ]);
    expect(w.clients[0].answers).toBeUndefined();
    expect(w).toMatchObject({ slots: [], plans: [], programmes: [] });
    expect(w.forms.length).toBeGreaterThan(0);
  });

  it("distinguishes intake from accepted clients and suppresses inactive alerts", () => {
    const c = newClient("Example", "Online", "Strength", seed().forms[0]);
    expect(alerts(c)).toEqual(["Awaiting intake"]);
    expect(alerts({ ...c, answers: ["Submitted"] })).toEqual(["Review intake"]);
    const flagged = seed().clients.find((client) =>
      alerts(client).includes("Discomfort reported"),
    )!;
    expect(flagged).toBeDefined();
    for (const status of ["Former", "Paused"]) {
      expect(alerts({ ...flagged, status })).toEqual([]);
    }
  });

  it("summarises completions once, prioritises discomfort and clears reviewed items", () => {
    const w = seed();
    const c = w.clients.find((client) => client.sessions.length)!;
    const done = {
      ...c.sessions[0],
      completed: Date.now(),
      reviewed: false,
      results: [],
    };
    const clean = {
      ...c,
      checks: [],
      goals: [],
      sessions: [done, { ...done, id: "2" }],
    };
    expect(alerts(clean)).toEqual(["2 workouts to review"]);
    const flagged = {
      ...done,
      id: "3",
      results: [{ actual: "4 × 8", feedback: "Discomfort" }],
    };
    expect(
      alerts({ ...clean, sessions: [...clean.sessions, flagged] }),
    ).toEqual(["Discomfort reported"]);
    expect(
      alerts({ ...clean, sessions: [{ ...flagged, reviewed: true }] }),
    ).toEqual([]);
  });

  it("checks due dates using local days and ignores answered or replied check-ins", () => {
    const w = seed();
    const check = {
      id: "response",
      form: w.forms[0],
      due: midnight(),
      repeat: 7,
    };
    const c = {
      ...w.clients.find((client) => client.id === "self")!,
      checks: [check],
    };
    expect(alerts(c)).toEqual([]);
    const late = { ...check, due: shift(check.due, -1) };
    expect(alerts({ ...c, checks: [late] })).toEqual(["Check-in overdue"]);
    const submitted = { ...late, answers: ["Good"] };
    expect(alerts({ ...c, checks: [submitted] })).toEqual([
      "Check-in received",
    ]);
    expect(
      alerts({ ...c, checks: [{ ...submitted, reply: "Thanks" }] }),
    ).toEqual([]);
  });
});

const start = new Date(2028, 0, 31, 9, 15).getTime();
const booking: Slot = {
  id: "session",
  series: "series",
  when: start,
  minutes: 60,
  service: "PT",
  location: "Studio",
  client: "self",
  state: "Booked",
};
const calendar: Workspace = createWorkspace("MuscleMetric");
const weekly = occurrences(start, "Weekly", 3);

describe("Coach calendar", () => {
  it("keeps repeat times local, clamps February and returns to the original day in March", () => {
    expect(occurrences(start, "Once", 4)).toEqual([start]);
    expect(weekly).toEqual([start, shift(start, 7), shift(start, 14)]);
    expect(occurrences(start, "Fortnightly", 3)).toEqual([
      start,
      shift(start, 14),
      shift(start, 28),
    ]);
    expect(occurrences(start, "Monthly", 3)).toEqual([
      start,
      new Date(2028, 1, 29, 9, 15).getTime(),
      new Date(2028, 2, 31, 9, 15).getTime(),
    ]);
  });

  it("rejects overlapping recurring dates atomically but allows adjacent or cancelled times", () => {
    const w = schedule(calendar, booking, [weekly[1]]);
    expect(() => schedule(w, booking, weekly)).toThrow(/already booked/);
    expect(w.slots).toHaveLength(1);
    const hour = 3600000;
    expect(() =>
      schedule(calendar, booking, [start, start + hour - 1]),
    ).toThrow(/already booked/);
    expect(
      schedule(calendar, booking, [start, start + hour]).slots,
    ).toHaveLength(2);
    const cancelled = { ...w, slots: [{ ...w.slots[0], cancelled: true }] };
    expect(
      schedule(cancelled, booking, weekly).slots.filter((s) => !s.cancelled),
    ).toHaveLength(3);
  });

  it("refuses booking for missing, pending or inactive clients", () => {
    for (const status of ["Paused", "Pending", "Former"]) {
      const w = { ...calendar, clients: [{ ...calendar.clients[0], status }] };
      expect(() => schedule(w, booking, weekly)).toThrow(/active client/);
    }
    expect(() =>
      schedule(calendar, { ...booking, client: "other" }, weekly),
    ).toThrow(/active client/);
  });

  it("rejects invalid times, durations and ambiguous replacements", () => {
    const w = schedule(calendar, booking, [start]);
    expect(() => schedule(w, booking, [NaN])).toThrow();
    expect(() => schedule(w, booking, [])).toThrow();
    expect(() =>
      schedule(w, { ...booking, minutes: 0 }, [weekly[1]]),
    ).toThrow();
    expect(() =>
      schedule(w, booking, weekly.slice(1), w.slots[0].id),
    ).toThrow();
    expect(() => schedule(w, booking, [weekly[1]], "unknown")).toThrow();
  });

  it("keeps IDs and unaffected sessions when moving one booking", () => {
    const full = schedule(calendar, booking, weekly);
    const first = full.slots[0];
    const moved = schedule(full, first, [shift(start, 1)], first.id);
    expect(moved.slots).toEqual(expect.arrayContaining(full.slots.slice(1)));
    expect(moved.slots.find((s) => s.id === first.id)).toEqual({
      ...first,
      when: shift(start, 1),
    });
  });
});
