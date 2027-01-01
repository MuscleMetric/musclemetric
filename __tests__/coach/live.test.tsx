import { Alert } from "react-native";
import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Coach from "@/features/coach/Coach";
import { seed } from "@/test-support/coach";
import {
  completeDraft,
  startDraft,
  validSet,
  initialExercise,
  totals,
} from "@/features/coach/liveModel";
import { persistDraft, restoreDraft } from "@/features/coach/liveDraft";
import { validateWorkspace as mockValidate } from "@/features/coach/validate";
import {
  blankExercise,
  removeClient,
  type Workspace,
} from "@/features/coach/model";

const mockRouter = {
  canGoBack: () => true,
  back: jest.fn(),
  replace: jest.fn(),
};
const mockRpc = jest.fn();
const cache = new Map<string, string>();
let mockWorkspace: Workspace,
  mockFail = false;
jest.setTimeout(20000);
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("@/lib/authContext", () => ({
  useAuth: () => ({ session: { user: { id: "owner" } } }),
}));
jest.mock("@/lib/supabase", () => ({
  supabase: { rpc: (...args: unknown[]) => mockRpc(...args) },
}));
jest.mock("@/features/coach/store", () => ({
  ...jest.requireActual("@/features/coach/store"),
  loadWorkspace: async () => ({ workspace: mockWorkspace, revision: 1 }),
  persist: async (owner: string, revision: number, w: Workspace) => {
    if (mockFail) throw Error("Offline");
    mockValidate(w);
    mockWorkspace = JSON.parse(JSON.stringify(w));
    return { workspace: mockWorkspace, revision: revision + 1 };
  },
}));
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: jest.requireActual("react-native").View,
  SafeAreaView: jest.requireActual("react-native").View,
}));
jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock("@/features/coach/History", () => ({
  PersonalHistory: () => null,
  LinkPersonal: () => null,
  Trend: () => null,
}));
const tap = (text: string) => fireEvent.press(screen.getByText(text));
beforeEach(() => {
  cache.clear();
  jest
    .mocked(AsyncStorage.getItem)
    .mockImplementation(async (k) => cache.get(k) ?? null);
  jest.mocked(AsyncStorage.setItem).mockImplementation(async (k, v) => {
    cache.set(k, v);
  });
  jest.mocked(AsyncStorage.removeItem).mockImplementation(async (k) => {
    cache.delete(k);
  });
  mockRpc.mockReturnValue({
    select: async () => ({
      data: [
        { id: "squat", name: "Back squat" },
        { id: "press", name: "Press" },
      ],
    }),
  });
  mockFail = false;
  mockWorkspace = seed();
  mockWorkspace.slots[0].when = Date.now();
  mockWorkspace.clients[1].sessions.push({
    id: "work",
    when: Date.now(),
    plan: mockWorkspace.plans[0],
  });
});
test("appointment → extra set and exercises → resume → retry → one attended workout", async () => {
  const original = JSON.stringify(mockWorkspace.plans);
  const r = render(<Coach />);
  fireEvent.press(await screen.findByLabelText(/Prepare session/));
  await act(async () => tap("Start session"));
  expect(screen.getByText("Live coaching")).toBeTruthy();
  tap("Add set");
  fireEvent.changeText(screen.getByLabelText("Set 5 weight in kg"), "12,5");
  fireEvent.press(screen.getByLabelText("Complete set 5"));
  tap("Add exercise");
  fireEvent.press(await screen.findByText("Back squat"));
  tap("Press");
  await act(async () => tap("Add (2)"));
  fireEvent.changeText(screen.getByLabelText("Set 1 reps"), "2.5");
  fireEvent.press(screen.getByLabelText("Complete set 1"));
  expect(screen.getByText(/whole reps/)).toBeTruthy();
  fireEvent.changeText(screen.getByLabelText("Set 1 reps"), "10");
  fireEvent.press(screen.getByLabelText("Complete set 1"));
  fireEvent.changeText(screen.getByPlaceholderText("Exercise notes"), "Steady");
  await act(async () => fireEvent.press(screen.getByLabelText("Back")));
  expect(screen.getByText(/Resume · Maya/)).toBeTruthy();
  r.unmount();
  render(<Coach />);
  fireEvent.press(await screen.findByText(/Resume · Maya/));
  expect(screen.getByDisplayValue("Steady")).toBeTruthy();
  expect(screen.getByText("2/14")).toBeTruthy();
  tap("Finish");
  mockFail = true;
  await act(async () => tap("Confirm attendance & finish"));
  expect(await screen.findByText("Offline")).toBeTruthy();
  expect(mockWorkspace.slots[0].attendedAt).toBeUndefined();
  mockFail = false;
  await act(async () => tap("Confirm attendance & finish"));
  await waitFor(() => expect(screen.queryByText("Session summary")).toBeNull());
  expect(screen.getByText("12.5 kg × 6")).toBeTruthy();
  expect(screen.getByText("Steady")).toBeTruthy();
  const saved = mockWorkspace.clients[1].sessions.find((s) => s.id === "work")!;
  expect(saved.live?.exercises.map((e) => e.target.name)).toEqual([
    "Assisted pull-up",
    "Row",
    "Back squat",
    "Press",
  ]);
  expect(saved.live?.exercises[0].sets).toHaveLength(1);
  expect(saved.plan.exercises).toHaveLength(2);
  expect(JSON.stringify(mockWorkspace.plans)).toBe(original);
  expect(mockWorkspace.slots[0].sessionId).toBe("work");
  expect(mockWorkspace.slots[0].attendedAt).toBe(saved.completed);
  expect(await restoreDraft("owner", mockWorkspace)).toBeNull();
  expect(mockRpc).toHaveBeenCalledTimes(1);
});
test("Quick Start saves actual sets only and recognises an acknowledged write after a restart", async () => {
  const d = startDraft(mockWorkspace, { client: "self" }, 1000);
  expect(() => completeDraft(mockWorkspace, d)).toThrow(/at least one/);
  d.exercises.push(
    initialExercise({ ...blankExercise(), name: "Row", reps: "9" }),
  );
  d.exercises[0].sets[0].done = true;
  await persistDraft("owner", d);
  expect(await restoreDraft("other", mockWorkspace)).toBeNull();
  const saved = completeDraft(mockWorkspace, d, 21000);
  expect(saved.clients[0].sessions[0].live?.seconds).toBe(20);
  expect(completeDraft(saved, d)).toBe(saved);
  expect(await restoreDraft("owner", saved)).toBeNull();
  expect(saved.slots).toEqual(mockWorkspace.slots);
  expect(totals(d.exercises)).toEqual({ kg: 0, count: 3, done: 1 });
});
test("attendance never follows a reassigned or cancelled booking and survives archival", () => {
  const client = mockWorkspace.clients[1],
    request = { client: client.id, assignment: "work", id: "slot" };
  const d = startDraft(mockWorkspace, request);
  d.exercises[0].sets[0].done = true;
  mockWorkspace.slots[0].cancelled = true;
  expect(() => completeDraft(mockWorkspace, d)).toThrow(/no longer available/);
  mockWorkspace.slots[0].cancelled = false;
  mockWorkspace.slots[0].client = "self";
  expect(() => completeDraft(mockWorkspace, d)).toThrow(/no longer available/);
  mockWorkspace.slots[0].client = client.id;
  const saved = completeDraft(mockWorkspace, d);
  expect(() => startDraft(saved, request)).toThrow();
  expect(removeClient(saved, client, 0).slots[0].cancelled).toBeFalsy();
});
test.each([
  ["-2", "6"],
  ["1.2.3", "4"],
  ["20", "0"],
  ["30", "4.5"],
])("rejects malformed set %s × %s", (weight, reps) => {
  expect(validSet({ weight, reps, done: true })).toBe(false);
});

test("recovery checks the original booking and prescription, including changes on another device", () => {
  const client = mockWorkspace.clients[1],
    request = { client: client.id, assignment: "work", id: "slot" };
  const d = startDraft(mockWorkspace, request);
  d.exercises[0].sets[0].done = true;
  const moved = JSON.parse(JSON.stringify(mockWorkspace)) as Workspace;
  moved.slots[0].when += 60000;
  expect(() => completeDraft(moved, d)).toThrow(/booking has moved/);
  moved.slots[0].when -= 60000;
  moved.clients[1].sessions[1].plan.id = "new-version";
  expect(() => completeDraft(moved, d)).toThrow(/workout changed/);
  expect(moved.slots[0].attendedAt).toBeUndefined();
});
test("an offline retry preserves the original finish time and duration", () => {
  const d = startDraft(
    mockWorkspace,
    { client: mockWorkspace.clients[1].id, assignment: "work", id: "slot" },
    1000,
  );
  d.exercises[0].sets[0].done = true;
  d.finishAttempt = 16000;
  const saved = completeDraft(mockWorkspace, d, 6000000);
  expect(saved.slots[0].attendedAt).toBe(16000);
  expect(saved.clients[1].sessions[1].live?.seconds).toBe(15);
});
test("malformed and mismatched local records never restore into another workspace", async () => {
  const d = startDraft(mockWorkspace, { client: "self" });
  await persistDraft("owner", d);
  const [key] = cache.keys();
  cache.set(key, JSON.stringify({ owner: "other", draft: d }));
  await expect(restoreDraft("owner", mockWorkspace)).rejects.toThrow();
  cache.set(key, "{broken");
  await expect(restoreDraft("owner", mockWorkspace)).rejects.toThrow();
  expect(cache.get(key)).toBe("{broken");
});

test("an existing Personal workout prevents both a new and a resumed self coaching session", async () => {
  const warn = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  try {
    cache.set(
      "live_workout:owner",
      JSON.stringify({ draftId: "local", userId: "owner" }),
    );
    const app = render(<Coach />);
    fireEvent.press(await screen.findByText("MuscleMetric"));
    await act(async () => tap("Start session"));
    expect(warn.mock.calls.at(-1)?.[0]).toBe("Personal workout in progress");
    expect(screen.queryByText("Live coaching")).toBeNull();
    app.unmount();
    const draft = startDraft(mockWorkspace, { client: "self" });
    await persistDraft("owner", draft);
    render(<Coach />);
    await screen.findByText(/Resume · MuscleMetric/);
    warn.mockClear();
    await act(async () => tap("Resume · MuscleMetric"));
    expect(warn.mock.calls.at(-1)?.[0]).toBe("Personal workout in progress");
    expect(await restoreDraft("owner", mockWorkspace)).toEqual(draft);
  } finally {
    warn.mockRestore();
  }
});
test("an unreadable coach draft needs explicit discard and leaves saved history untouched", async () => {
  const warn = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  try {
    cache.set("coach:live:v1:owner", "bad");
    render(<Coach />);
    fireEvent.press(await screen.findByText(/Unreadable draft/));
    expect(cache.get("coach:live:v1:owner")).toBe("bad");
    const discard = warn.mock.calls[0][2]?.find(
      (item) => item.style === "destructive",
    );
    await act(async () => {
      discard?.onPress?.();
    });
    expect(await restoreDraft("owner", mockWorkspace)).toBeNull();
    expect(mockWorkspace.clients[1].sessions).toHaveLength(2);
  } finally {
    warn.mockRestore();
  }
});

test("manual attendance, reversal and no-show preserve the workout and reconcile the balance across relaunch", async () => {
  mockWorkspace.clients[1].sessionLedger = [
    { at: Date.now(), id: "grant", delta: 1, reason: "Initial" },
  ];
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  try {
    render(<Coach />);
    fireEvent.press(await screen.findByLabelText(/Prepare session/));
    tap("Record attendance");
    await act(async () => tap("Confirm attended"));
    expect(await screen.findByText("Attendance confirmed")).toBeTruthy();
    const ledger = () =>
      mockWorkspace.clients[1].sessionLedger!.map((e) => e.delta);
    expect(ledger()).toEqual([-1, 1]);
    expect(mockWorkspace.clients[1].sessions[1].completed).toBeUndefined();
    tap("Correct attendance");
    await act(async () => {
      alert.mock.calls.at(-1)![2]![1].onPress!();
    });
    expect(ledger()).toEqual([1, -1, 1]);
    tap("Record attendance");
    tap("No-show");
    await act(async () => {
      alert.mock.calls.at(-1)![2]![1].onPress!();
    });
    expect(mockWorkspace.slots[0].noShowAt).toBeTruthy();
    expect(ledger()).toEqual([1, -1, 1]);
    screen.unmount();
    render(<Coach />);
    expect(await screen.findByText("No-show")).toBeTruthy();
    expect(screen.queryByLabelText(/Prepare session/)).toBeNull();
  } finally {
    alert.mockRestore();
  }
});

test("a treadmill interval survives relaunch and saves distance and time alongside lifting", async () => {
  mockRpc.mockReturnValue({
    select: async () => ({
      data: [
        { id: "indoor", name: "Treadmill run", type: "cardio" },
        { id: "squat", name: "Squat", type: "strength" },
      ],
    }),
  });
  const r = render(<Coach />);
  fireEvent.press(await screen.findByLabelText(/Prepare session/));
  await act(async () => tap("Start session"));
  fireEvent.changeText(screen.getByLabelText("Set 1 weight in kg"), "10");
  fireEvent.press(screen.getByLabelText("Complete set 1"));
  tap("Add exercise");
  await screen.findByText("Squat");
  fireEvent.press(screen.getByRole("button", { name: "Cardio" }));
  expect(screen.queryByText("Squat")).toBeNull();
  tap("Treadmill run");
  await act(async () => tap("Add (1)"));
  expect(screen.queryByLabelText("Set 1 weight in kg")).toBeNull();
  expect(screen.queryByLabelText("Set 2 minutes")).toBeNull();
  tap("Complete set 1");
  expect(screen.getByText(/0–59/)).toBeTruthy();
  fireEvent.changeText(screen.getByLabelText("Set 1 distance (km)"), "2,5");
  fireEvent.changeText(screen.getByLabelText("Set 1 minutes"), "12");
  fireEvent.changeText(screen.getByLabelText("Set 1 seconds"), "30");
  expect(screen.getByText("2.5 km · 12:30 · 5:00 /km")).toBeTruthy();
  tap("Complete set 1");
  await act(async () => tap("Add set"));
  expect(screen.getByLabelText("Set 2 minutes").props.value).toBe("");
  await act(async () => fireEvent.press(screen.getByLabelText("Back")));
  r.unmount();
  render(<Coach />);
  fireEvent.press(await screen.findByText(/Resume · Maya/));
  expect(screen.getByDisplayValue("2.5")).toBeTruthy();
  tap("Finish");
  await act(async () => tap("Confirm attendance & finish"));
  expect(await screen.findByText("2.5 km · 12:30")).toBeTruthy();
  const session = mockWorkspace.clients[1].sessions.find(
    (s) => s.id === "work",
  )!;
  expect(totals(session.live!.exercises)).toMatchObject({ kg: 60, done: 2 });
  expect(session.live!.exercises.at(-1)?.sets).toHaveLength(1);
  expect(session.plan.exercises).toHaveLength(2);
});

test("cardio accepts distance or duration independently, and rejects invalid times and distances", () => {
  const row = initialExercise({ ...blankExercise(), name: "Treadmill run" });
  const interval = row.sets[0];
  expect(row.sets).toHaveLength(1);
  expect(validSet(interval)).toBe(false);
  const valid = (distance: string, minutes: string, seconds: string) =>
    validSet({ ...interval, cardio: { distance, minutes, seconds } });
  expect(valid("1.25", "", "")).toBe(true);
  expect(valid("", "30", "")).toBe(true);
  expect(valid("", "", "30")).toBe(true);
  expect(valid("1", "1", "60")).toBe(false);
  expect(valid("1", "1.2", "")).toBe(false);
  expect(valid("-1", "2", "")).toBe(false);
  expect(valid("0", "0", "0")).toBe(false);
});

test("an unfinished exercise can switch to manual cardio without changing the assigned plan", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const prescribed = JSON.stringify(mockWorkspace.clients[1].sessions[1].plan);
  try {
    render(<Coach />);
    fireEvent.press(await screen.findByLabelText(/Prepare session/));
    await act(async () => tap("Start session"));
    fireEvent.changeText(
      screen.getByPlaceholderText("Exercise notes"),
      "Warm up",
    );
    tap("Log distance and time");
    expect(screen.getByLabelText("Set 1 weight in kg")).toBeTruthy();
    await act(async () => {
      alert.mock.calls.at(-1)![2]![1].onPress!();
    });
    expect(screen.getByDisplayValue("Warm up")).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText("Set 1 minutes"), "10");
    await act(async () => tap("Complete set 1"));
    expect(screen.queryByText("Log weight and reps")).toBeNull();
    tap("Finish");
    await act(async () => tap("Confirm attendance & finish"));
    await screen.findByText("10:00");
    expect(JSON.stringify(mockWorkspace.clients[1].sessions[1].plan)).toBe(
      prescribed,
    );
  } finally {
    alert.mockRestore();
  }
});
