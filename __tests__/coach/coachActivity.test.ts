import Storage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import * as Activity from "expo-live-activity";
import { seed } from "@/test-support/coach";
import {
  initialExercise,
  startDraft,
  type Draft,
} from "@/features/coach/liveModel";
import {
  clearCoachActivity,
  useCoachActivity,
} from "@/features/coach/useCoachActivity";

jest.mock("expo-live-activity", () => ({
  startActivity: jest.fn(),
  updateActivity: jest.fn(),
  stopActivity: jest.fn(),
}));
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));
const w = seed();
const client = w.clients[1];
const original = startDraft(w, { client: client.id }, 1000);
const storage = new Map<string, string>();
const start = jest.mocked(Activity.startActivity);
const stop = jest.mocked(Activity.stopActivity);
const update = jest.mocked(Activity.updateActivity);
const activityKey = "coach:activity:v1";
beforeEach(() => {
  storage.clear();
  jest
    .mocked(Storage.getItem)
    .mockImplementation(async (key) => storage.get(key) ?? null);
  jest.mocked(Storage.setItem).mockImplementation(async (key, value) => {
    storage.set(key, value);
  });
  jest.mocked(Storage.removeItem).mockImplementation(async (key) => {
    storage.delete(key);
  });
  start.mockReturnValue("coach-id");
});

test("Quick Start keeps one timer and updates only for visible exercise progress", async () => {
  const hook = renderHook(
    ({ draft }: { draft: Draft | null }) =>
      useCoachActivity("owner", draft, client, true),
    { initialProps: { draft: original } },
  );
  await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
  expect(start).toHaveBeenCalledWith(
    {
      title: "Coach · Maya",
      subtitle: "Quick Start\nChoose an exercise",
      progressBar: { date: 1000 },
    },
    { deepLinkUrl: "coach" },
  );
  expect(storage.get(activityKey)).toBe("coach-id");
  const row = initialExercise(w.plans[0].exercises[0]);
  row.note = "private exercise note";
  const next = { ...original, note: "private workout note", exercises: [row] };
  hook.rerender({ draft: next });
  expect(update).toHaveBeenCalledWith("coach-id", {
    title: "Coach · Maya",
    subtitle: "Assisted pull-up\n0 of 4 sets complete",
    progressBar: { date: 1000 },
  });
  row.sets[0].weight = "64";
  hook.rerender({ draft: { ...next } });
  expect(update).toHaveBeenCalledTimes(1);
  row.sets[0].done = true;
  hook.rerender({ draft: { ...next } });
  expect(update.mock.calls.at(-1)?.[1].subtitle).toContain("1 of 4 sets");
  const run = initialExercise({
    ...row.target,
    name: "Treadmill\nrun",
    sets: "2",
  });
  run.sets[0].cardio = { minutes: "12", seconds: "11", distance: "2" };
  hook.rerender({ draft: { ...next, exercises: [row, run], index: 1 } });
  expect(update.mock.calls.at(-1)?.[1].subtitle).toBe(
    "Treadmill run\n0 of 2 intervals complete",
  );
  expect(start).toHaveBeenCalledTimes(1);
  hook.rerender({ draft: null });
  expect(stop).toHaveBeenCalledWith("coach-id", { title: "Coach" });
  await waitFor(() => expect(storage.has(activityKey)).toBe(false));
});

test("recovers after a process restart without adopting a Personal activity", async () => {
  storage.set("personal", "personal-id");
  storage.set(activityKey, "prior-coach");
  const hook = renderHook(
    ({ ready, owner }: { ready: boolean; owner: string }) =>
      useCoachActivity(owner, original, client, ready),
    { initialProps: { ready: false, owner: "owner" } },
  );
  await waitFor(() =>
    expect(stop).toHaveBeenCalledWith("prior-coach", { title: "Coach" }),
  );
  expect(start).not.toHaveBeenCalled();
  hook.rerender({ ready: true, owner: "owner" });
  await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
  hook.rerender({ ready: false, owner: "second" });
  expect(stop).toHaveBeenCalledWith("coach-id", { title: "Coach" });
  expect(stop).toHaveBeenCalledTimes(2);
  expect(storage.get("personal")).toBe("personal-id");
  expect(start).toHaveBeenCalledTimes(1);
});

test("outstanding startup cannot show private content after account change or unmount", async () => {
  let resolve!: (id: string | null) => void;
  jest.mocked(Storage.getItem).mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const hook = renderHook(() =>
    useCoachActivity("owner", original, client, true),
  );
  await waitFor(() => expect(resolve).toBeDefined());
  hook.unmount();
  resolve(null);
  await clearCoachActivity();
  expect(start).not.toHaveBeenCalled();
});

test("unauthorized, mismatched and inactive clients cannot appear on the Lock Screen", async () => {
  const hook = renderHook(
    ({ owner, current }: { owner: string; current: typeof client }) =>
      useCoachActivity(owner, original, current, true),
    { initialProps: { owner: "", current: client } },
  );
  hook.rerender({ owner: "owner", current: w.clients[0] });
  hook.rerender({ owner: "owner", current: { ...client, status: "Former" } });
  await clearCoachActivity();
  expect(start).not.toHaveBeenCalled();
});

test("disabled Live Activities and dismissal do not interrupt coaching", async () => {
  start.mockImplementationOnce(() => {
    throw Error("Disabled");
  });
  const hook = renderHook(
    ({ draft }: { draft: Draft | null }) =>
      useCoachActivity("owner", draft, client, true),
    { initialProps: { draft: original } },
  );
  await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
  hook.rerender({ draft: { ...original, id: "next" } });
  await waitFor(() => expect(start).toHaveBeenCalledTimes(2));
  update.mockImplementationOnce(() => {
    throw Error("Dismissed");
  });
  stop.mockImplementationOnce(() => {
    throw Error("Dismissed");
  });
  hook.rerender({
    draft: {
      ...original,
      id: "next",
      exercises: [initialExercise(w.plans[0].exercises[0])],
    },
  });
  expect(update).toHaveBeenCalledTimes(1);
  hook.unmount();
  await act(async () => {
    await clearCoachActivity();
  });
  expect(start).toHaveBeenCalledTimes(2);
  expect(stop).toHaveBeenCalledTimes(1);
});

test("a finish attempt stops the timer, and Keep coaching uses the original start time", async () => {
  const hook = renderHook(
    ({ draft }: { draft: Draft }) =>
      useCoachActivity("owner", draft, client, true),
    { initialProps: { draft: original } },
  );
  await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
  hook.rerender({ draft: { ...original, finishAttempt: 2000 } });
  expect(stop).toHaveBeenCalledWith("coach-id", { title: "Coach" });
  hook.rerender({ draft: original });
  await waitFor(() => expect(start).toHaveBeenCalledTimes(2));
  expect(start.mock.calls[1][0].progressBar).toEqual({ date: 1000 });
  hook.unmount();
  await clearCoachActivity();
});
