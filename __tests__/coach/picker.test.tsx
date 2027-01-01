import React, { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { CoachExercisePicker } from "@/features/coach/CoachExercisePicker";
import { Context, type Store } from "@/features/coach/store";
import {
  blankExercise,
  type Exercise,
  type Workspace,
} from "@/features/coach/model";
import { createWorkspace } from "@/features/coach/workspace";

const mockRpc = jest.fn();
const select = jest.fn();
const onAdd = jest.fn();
const onClose = jest.fn();
const save = jest.fn();
jest.mock("@/lib/supabase", () => ({
  supabase: { rpc: (...args: unknown[]) => mockRpc(...args) },
}));
jest.mock("@/lib/authContext", () => ({ useAuth: jest.fn() }));
jest.mock("expo-router", () => ({ useRouter: jest.fn() }));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: jest.requireActual("react-native").View,
  SafeAreaView: jest.requireActual("react-native").View,
}));
jest.mock("@react-native-community/datetimepicker", () => () => null);

const catalog = [
  {
    id: "squat",
    name: "Back squat",
    equipment: "Barbell",
    muscle_names: ["Quads", "Glutes"],
    is_favorite: true,
    last_used_at: "yesterday",
    sets_count: 6,
  },
  {
    id: "row",
    name: "Chest-supported row",
    equipment: "Dumbbells",
    muscle_names: ["Back"],
  },
  { id: "fly", name: "Cable fly", equipment: "Cable", muscle_names: ["Chest"] },
];
function Fixture({ existing = [] }: { existing?: Exercise[] }) {
  const [w, set] = useState(() => createWorkspace("MuscleMetric"));
  const store: Store = {
    w,
    page: { screen: "Library" },
    busy: false,
    back: jest.fn(),
    update: jest.fn(),
    open: jest.fn(),
    edit: jest.fn(),
    remember: jest.fn(),
    run: jest.fn(),
    save: async (next: Workspace) => {
      await save(next);
      set(next);
    },
  };
  return (
    <Context.Provider value={store}>
      <CoachExercisePicker
        existing={existing}
        onAdd={onAdd}
        onClose={onClose}
      />
    </Context.Provider>
  );
}

const tap = (title: string) => fireEvent.press(screen.getByText(title));
const search = (q: string) =>
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), q);
beforeEach(() => {
  jest.useFakeTimers();
  mockRpc.mockReturnValue({ select });
  select.mockResolvedValue({ data: catalog, error: null });
});

afterEach(() => {
  act(() => jest.runOnlyPendingTimers());
  jest.useRealTimers();
});

test("uses public exercises only, excludes existing IDs and keeps tap order across searches", async () => {
  render(
    <Fixture
      existing={[{ ...blankExercise(), name: "Bench fly", catalogueId: "fly" }]}
    />,
  );
  await screen.findByText("Back squat");
  expect(mockRpc).toHaveBeenCalledWith("get_exercise_picker_data", {
    p_include_private: false,
  });
  expect(select).toHaveBeenCalledWith("id,name,type,equipment,muscle_names");
  expect(screen.getByLabelText("Favourite Back squat")).toBeTruthy();
  tap("Cable fly");
  expect(screen.getByText("Add (0)")).toBeTruthy();
  search("row");
  tap("Chest-supported row");
  search("squat");
  tap("Back squat");
  await act(async () => tap("Add (2)"));
  const items = onAdd.mock.calls[0][0];
  expect(items.map((item: Exercise) => item.catalogueId)).toEqual([
    "row",
    "squat",
  ]);
  expect(items[1]).toEqual({
    ...blankExercise(),
    name: "Back squat",
    catalogueId: "squat",
    equipment: "Barbell",
    muscles: ["Quads", "Glutes"],
  });
  expect(save).not.toHaveBeenCalled();
});
test("a failed add retains chosen order, including manual changes", async () => {
  onAdd.mockRejectedValueOnce(Error("Try again"));
  render(<Fixture />);
  await screen.findByText("Back squat");
  tap("Back squat");
  tap("Cable fly");
  tap("Review order");
  fireEvent.press(screen.getByLabelText("Move Cable fly up"));
  tap("Add (2)");
  await screen.findByText("Try again");
  await act(async () => tap("Add (2)"));
  expect(onAdd).toHaveBeenCalledTimes(2);
  expect(onAdd.mock.calls[0]).toEqual(onAdd.mock.calls[1]);
  expect(onAdd.mock.calls[1][0].map((e: Exercise) => e.name)).toEqual([
    "Cable fly",
    "Back squat",
  ]);
});
test("combines muscle, equipment and Coach-only favourites without toggling the selection", async () => {
  render(<Fixture />);
  await screen.findByText("Back squat");
  tap("Muscle");
  tap("Glutes");
  expect(screen.queryByText("Chest-supported row")).toBeNull();
  tap("Equipment");
  tap("Cable");
  expect(screen.queryByText("Back squat")).toBeNull();
  tap("Clear filters");
  fireEvent.press(screen.getByLabelText("Favourite Cable fly"));
  await screen.findByLabelText("Unfavourite Cable fly");
  tap("Favourites");
  expect(screen.getByText("Cable fly")).toBeTruthy();
  expect(screen.queryByText("Back squat")).toBeNull();
  expect(screen.getByText("Add (0)")).toBeTruthy();
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ coachFavourites: ["fly"] }),
  );
  expect(mockRpc).toHaveBeenCalledTimes(1);
});
test("Coach creation keeps entered text on failure and selects exactly one saved exercise", async () => {
  save.mockRejectedValueOnce(Error("Offline"));
  render(<Fixture />);
  await screen.findByText("Back squat");
  tap("Cable fly");
  search("Incline press");
  tap("Create");
  fireEvent.changeText(
    screen.getByPlaceholderText("Muscles, separated by commas"),
    "Chest, Arms, Chest",
  );
  fireEvent.changeText(
    screen.getByPlaceholderText("Equipment (optional)"),
    "Dumbbells",
  );
  tap("Save and select");
  await screen.findByText("Offline");
  expect(screen.getByDisplayValue("Incline press")).toBeTruthy();
  tap("Save and select");
  await screen.findByText("Add (2)");
  await act(async () => tap("Add (2)"));
  const item = save.mock.calls[1][0].coachExercises[0];
  expect(item).toEqual(
    expect.objectContaining({
      catalogueId: expect.stringMatching(/^coach-/),
      name: "Incline press",
      equipment: "Dumbbells",
      muscles: ["Chest", "Arms"],
    }),
  );
  expect(onAdd.mock.calls[0][0][1]).toEqual(item);
  expect(mockRpc).toHaveBeenCalledTimes(1);
});
test("failed catalogue requests can retry and repeated taps do not duplicate adds", async () => {
  select.mockRejectedValueOnce(Error("Private network error"));
  let finish!: () => void;
  onAdd.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  render(<Fixture />);
  fireEvent.press(await screen.findByText("Retry"));
  await screen.findByText("Cable fly");
  tap("Cable fly");
  tap("Add (1)");
  tap("Add (1)");
  expect(onAdd).toHaveBeenCalledTimes(1);
  await act(async () => finish());
  expect(screen.getByText("Add (1)")).toBeTruthy();
});

test("a slow catalogue request preserves newly created Coach items and selections", async () => {
  let complete!: (result: { data: typeof catalog; error: null }) => void;
  select.mockReturnValueOnce(
    new Promise((resolve) => {
      complete = resolve;
    }),
  );
  render(<Fixture />);
  expect(screen.getByLabelText("Loading exercises")).toBeTruthy();
  tap("Create");
  fireEvent.changeText(
    screen.getByPlaceholderText("Exercise name"),
    "Offset lunge",
  );
  tap("Save and select");
  await screen.findByText("Add (1)");
  await act(async () => complete({ data: catalog, error: null }));
  expect(screen.getByText("Offset lunge")).toBeTruthy();
  tap("Back squat");
  await act(async () => tap("Add (2)"));
  expect(onAdd.mock.calls[0][0].map((e: Exercise) => e.name)).toEqual([
    "Offset lunge",
    "Back squat",
  ]);
});

test("leaving an unfinished selection does not modify the session", async () => {
  render(<Fixture />);
  await screen.findByText("Back squat");
  tap("Back squat");
  fireEvent.press(screen.getByLabelText("Close exercise picker"));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onAdd).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});

test("catalogue type drives cardio selection even with unfamiliar exercise names", async () => {
  select.mockResolvedValue({
    data: [{ id: "ergo", name: "Ergometer", type: "cardio" }],
  });
  render(<Fixture />);
  await screen.findByText("Ergometer");
  fireEvent.press(screen.getByRole("button", { name: "Cardio" }));
  tap("Ergometer");
  await act(async () => tap("Add (1)"));
  expect(onAdd.mock.calls[0][0][0]).toMatchObject({
    logging: "cardio",
    sets: "1",
    reps: "",
  });
});
