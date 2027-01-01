import React from "react";
import {
  Alert,
  BackHandler,
  PanResponder,
  type GestureResponderEvent,
  type PanResponderGestureState,
} from "react-native";
import { act, fireEvent, render } from "@testing-library/react-native";
import CoachRoute from "@/app/coach";
import { createWorkspace } from "@/features/coach/workspace";

const mockRouter = {
  canGoBack: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
};
const mockOptions = jest.fn();
const mockQuery = {
  select: jest.fn(),
  eq: jest.fn(),
  update: jest.fn(),
  maybeSingle: jest.fn(),
};
const mockRpc = jest.fn();
let mockUser: string | null;

jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  Stack: {
    Screen: ({ options }: { options: unknown }) => {
      mockOptions(options);
      return null;
    },
  },
}));
jest.mock("@/lib/authContext", () => ({
  useAuth: () => ({ session: mockUser ? { user: { id: mockUser } } : null }),
}));
jest.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => mockQuery,
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: jest.requireActual("react-native").View,
  SafeAreaView: jest.requireActual("react-native").View,
}));
jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock("@react-native-async-storage/async-storage", () => ({}));

beforeEach(() => {
  mockUser = "owner";
  mockRouter.canGoBack.mockReturnValue(true);
  mockQuery.select.mockReturnThis();
  mockQuery.eq.mockReturnThis();
  mockQuery.update.mockReturnThis();
  mockQuery.maybeSingle.mockResolvedValue({
    data: { revision: 1, workspace: createWorkspace("MuscleMetric") },
  });
});
afterEach(() => {
  jest.restoreAllMocks();
});

test("opening /coach directly checks access and never provisions an unapproved account", async () => {
  mockUser = null;
  const r = render(<CoachRoute />);
  expect(mockQuery.select).not.toHaveBeenCalled();
  mockUser = "unapproved";
  mockQuery.maybeSingle.mockResolvedValueOnce({ data: null });
  await act(async () => r.rerender(<CoachRoute />));
  expect(mockQuery.eq).toHaveBeenCalledWith("owner_id", "unapproved");
  expect(mockRouter.replace).toHaveBeenCalledWith("/(tabs)");
  expect(r.queryByText("MuscleMetric")).toBeNull();
  expect(mockQuery.update).not.toHaveBeenCalled();
  expect(mockRpc).not.toHaveBeenCalled();
});

test("root swipes and hardware back stay in Coach, while detail swipes pop one page", async () => {
  const gestures = jest.spyOn(PanResponder, "create");
  const listeners = jest.spyOn(BackHandler, "addEventListener");
  const r = render(<CoachRoute />);
  await r.findByText("MuscleMetric");
  expect(mockOptions).toHaveBeenCalledWith(
    expect.objectContaining({ gestureEnabled: false }),
  );

  const event = {} as GestureResponderEvent;
  const edgeSwipe = { x0: 3, dx: 99, dy: 1, vx: 1 } as PanResponderGestureState;
  const gesture = () => gestures.mock.calls.at(-1)![0];
  const captures = () =>
    gesture().onMoveShouldSetPanResponderCapture!(event, edgeSwipe);
  const pressBack = () => {
    const listener = listeners.mock.calls.at(-1)![1];
    act(() => {
      expect(listener()).toBe(true);
    });
  };

  expect(captures()).toBe(false);
  pressBack();
  fireEvent.press(r.getByText("MuscleMetric"));
  expect(captures()).toBe(true);
  act(() => gesture().onPanResponderRelease!(event, edgeSwipe));
  expect(r.queryByLabelText("Back")).toBeNull();
  expect(captures()).toBe(false);
  fireEvent.press(r.getByText("Clients"));
  fireEvent.press(r.getByText("MuscleMetric"));
  pressBack();
  expect(r.queryByLabelText("Back")).toBeNull();
  pressBack();
  expect(mockRouter.back).not.toHaveBeenCalled();
  expect(mockRouter.replace).not.toHaveBeenCalled();
  expect(r.queryByText("Personal mode")).toBeNull();
  fireEvent.press(r.getByRole("tab", { name: "Today" }));
  fireEvent.press(r.getByRole("button", { name: "Personal mode" }));
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
});

test("Personal exits to Home on a direct launch without a previous route", async () => {
  mockRouter.canGoBack.mockReturnValue(false);
  const r = render(<CoachRoute />);
  fireEvent.press(await r.findByRole("button", { name: "Personal mode" }));
  expect(mockRouter.replace).toHaveBeenCalledWith("/(tabs)");
  expect(mockRouter.back).not.toHaveBeenCalled();
});

test("each Coach tab has one page heading and only Today can switch modes", async () => {
  const r = render(<CoachRoute />);
  await r.findByRole("header", { name: "Today" });
  expect(r.queryByLabelText("Coach menu")).toBeNull();
  for (const name of ["Clients", "Calendar", "Library", "Insights", "Today"]) {
    fireEvent.press(r.getByRole("tab", { name }));
    expect(r.getByRole("header", { name })).toBeTruthy();
    expect(r.getAllByText(name)).toHaveLength(2); // heading and selected tab
    expect(!!r.queryByRole("button", { name: "Personal mode" })).toBe(
      name === "Today",
    );
  }
  fireEvent.press(r.getByText("MuscleMetric"));
  expect(r.getByRole("header", { name: "Client profile" })).toBeTruthy();
  expect(r.queryByText("Personal mode")).toBeNull();
  expect(mockRouter.back).not.toHaveBeenCalled();
});

test("a new account cannot see open Personal results while its grant check is pending", async () => {
  mockRpc.mockResolvedValueOnce({
    data: {
      items: [
        {
          workout_history_id: "first-owner",
          title: "First owner's workout",
          completed_at: new Date().toISOString(),
          sets_count: 1,
          volume_kg: 20,
        },
      ],
    },
  });
  const r = render(<CoachRoute />);
  fireEvent.press(await r.findByText("MuscleMetric"));
  fireEvent.press(r.getByText("View my own history"));
  await r.findByText("First owner's workout");

  let deny!: () => void;
  mockQuery.maybeSingle.mockReturnValueOnce(
    new Promise((resolve) => {
      deny = () => resolve({ data: null });
    }),
  );
  mockUser = "different-owner";
  r.rerender(<CoachRoute />);
  expect(r.queryByText("First owner's workout")).toBeNull();
  expect(mockQuery.eq).toHaveBeenLastCalledWith("owner_id", "different-owner");
  await act(async () => deny());
  expect(mockRouter.replace).toHaveBeenCalledWith("/(tabs)");
  expect(mockRpc).toHaveBeenCalledTimes(1);
});

test("removing the self client prevents restoring independent Personal history on another tab", async () => {
  const confirm = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const workout = {
    workout_history_id: "personal",
    title: "Independent session",
    completed_at: new Date().toISOString(),
    sets_count: 2,
    volume_kg: 100,
  };
  mockRpc.mockImplementation(async (name) => ({
    data:
      name === "get_workout_history_feed"
        ? { items: [workout] }
        : {
            header: { ...workout, notes: "Personal note" },
            stats: workout,
            exercises: [],
          },
  }));
  const r = render(<CoachRoute />);
  fireEvent.press(await r.findByText("MuscleMetric"));
  fireEvent.press(r.getByText("View my own history"));
  fireEvent.press(await r.findByText(workout.title));
  await r.findByText("Personal note");
  fireEvent.press(r.getByText("Clients"));
  fireEvent.press(r.getByText("MuscleMetric"));
  fireEvent.press(r.getByText("View my own history"));
  await r.findByText(workout.title);
  mockQuery.maybeSingle.mockResolvedValueOnce({ data: { revision: 2 } });
  fireEvent.press(r.getByText("Remove client"));
  const remove = confirm.mock.calls[0][2]!.find(
    (b) => b.style === "destructive",
  );
  await act(async () => {
    remove!.onPress!();
  });
  await r.findByText("0 clients");
  mockRpc.mockClear();
  await act(async () => fireEvent.press(r.getByText("Today")));
  expect(mockRpc).not.toHaveBeenCalled();
  expect(r.queryByText("Personal note")).toBeNull();
});
