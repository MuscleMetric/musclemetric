import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render } from "@testing-library/react-native";
import MyCoach from "@/features/myCoach/MyCoach";
import { useMyCoach, type Connection } from "@/features/myCoach/connection";

const mockRouter = {
  canGoBack: jest.fn(),
  back: jest.fn(),
  replace: jest.fn(),
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("@/features/myCoach/connection", () => ({ useMyCoach: jest.fn() }));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: jest.requireActual("react-native").View,
}));
jest.mock(
  "@/app/features/workouts/live/session/useActiveWorkoutSession",
  () => ({
    useActiveWorkoutSession: () => ({ hasActiveWorkout: true }),
  }),
);

const defaults = {
  strength: false,
  cardio: false,
  history: "connection",
} as const;
const invitation: Connection = {
  id: "test-link",
  revision: 0,
  coach: "testcoach",
  status: "pending",
  expiresAt: "2099-05-01T09:00:00Z",
  sharing: defaults,
  bookings: [],
  assignments: [],
};
const active: Connection = {
  ...invitation,
  status: "active",
  revision: 1,
  sharing: { strength: true, cardio: false, history: "four_weeks" },
  bookings: [
    {
      when: Date.UTC(2099, 7, 3),
      minutes: 45,
      location: "Gym",
      state: "Booked",
      service: "Training session",
    },
  ],
  assignments: [{ when: Date.UTC(2099, 7, 4), title: "Upper body" }],
};
const submit = jest.fn();
const refresh = jest.fn();

function show(
  data: Connection | null,
  state: Partial<ReturnType<typeof useMyCoach>> = {},
) {
  jest.mocked(useMyCoach).mockReturnValue({
    data,
    known: !!data,
    refresh,
    submit,
    loading: false,
    saving: false,
    error: false,
    ...state,
  });
}
beforeEach(() => {
  submit.mockResolvedValue(true);
  mockRouter.canGoBack.mockReturnValue(true);
});
afterEach(() => {
  jest.restoreAllMocks();
});

test("invitation identifies the coach and never requires sharing to connect", () => {
  show(invitation);
  const screen = render(<MyCoach />);
  expect(screen.getByText("@testcoach")).toBeTruthy();
  expect(screen.getByText(/Expires/)).toBeTruthy();
  expect(screen.queryByText("History to share")).toBeNull();
  expect(submit).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText("Accept invitation"));
  expect(submit).toHaveBeenCalledWith("accept", defaults);
});

test("a failed acceptance preserves explicit consent choices until the invitation changes", () => {
  show(invitation);
  const screen = render(<MyCoach />);
  fireEvent(
    screen.getByLabelText("Share cardio summaries"),
    "valueChange",
    true,
  );
  fireEvent.press(screen.getByText("Last 3 months"));
  fireEvent.press(screen.getByText("Accept invitation"));
  expect(submit).toHaveBeenCalledWith("accept", {
    strength: false,
    cardio: true,
    history: "three_months",
  });
  show(invitation, { saving: true });
  screen.rerender(<MyCoach />);
  expect(screen.queryByText("Accept invitation")).toBeNull();
  show(invitation, { error: true });
  screen.rerender(<MyCoach />);
  expect(screen.getByRole("radio", { name: "Last 3 months" })).toBeChecked();
  fireEvent.press(screen.getByText("Refresh"));
  expect(refresh).toHaveBeenCalledTimes(1);
  show({ ...invitation, id: "replacement" });
  screen.rerender(<MyCoach />);
  expect(screen.queryByText("History to share")).toBeNull();
});

test("the active client sees bookings and assignments and can withdraw all sharing", () => {
  show(active);
  const screen = render(<MyCoach />);
  expect(screen.getByText("Training session")).toBeTruthy();
  expect(screen.getByText(/45 min · Gym · Booked/)).toBeTruthy();
  expect(screen.getByText("Upper body")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("Refresh training"));
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("radio", { name: "Last 4 weeks" })).toBeChecked();
  fireEvent(
    screen.getByLabelText("Share strength summaries"),
    "valueChange",
    false,
  );
  expect(submit).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText("Save sharing"));
  expect(submit).toHaveBeenCalledWith("update", defaults);
  show({ ...active, revision: 2, sharing: defaults });
  screen.rerender(<MyCoach />);
  expect(screen.queryByText("Save sharing")).toBeNull();
  expect(screen.queryByText("History to share")).toBeNull();
});

test.each<[string, Connection, string]>([
  ["Decline invitation", invitation, "decline"],
  ["Disconnect coach", active, "disconnect"],
])("%s requires confirmation", (label, data, action) => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  show(data);
  const screen = render(<MyCoach />);
  fireEvent.press(screen.getByText(label));
  const buttons = alert.mock.calls[0][2]!;
  expect(buttons[0].style).toEqual("cancel");
  expect(submit).not.toHaveBeenCalled();
  act(() => {
    buttons[1].onPress?.();
  });
  expect(submit).toHaveBeenCalledWith(action, data.sharing);
  show(null);
  screen.rerender(<MyCoach />);
  expect(screen.getByText("No coach connected")).toBeTruthy();
  expect(screen.queryByText("@testcoach")).toBeNull();
});

test("loading, empty and error states provide a way back and retry without edits", () => {
  show(null, { loading: true });
  const screen = render(<MyCoach />);
  expect(screen.getByLabelText("Loading My Coach")).toBeTruthy();
  show(null, { error: true });
  screen.rerender(<MyCoach />);
  fireEvent.press(screen.getByText("Try again"));
  show(null);
  screen.rerender(<MyCoach />);
  fireEvent.press(screen.getByText("Check for invitations"));
  expect(refresh).toHaveBeenCalledTimes(2);
  fireEvent.press(screen.getByLabelText("Back"));
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
  expect(submit).not.toHaveBeenCalled();
});

test("a missing username prevents acceptance but never blocks withdrawal", () => {
  show({ ...invitation, coach: "" });
  const screen = render(<MyCoach />);
  expect(screen.queryByText("Accept invitation")).toBeNull();
  expect(screen.queryByText("Workout sharing")).toBeNull();
  expect(screen.getByText("Decline invitation")).toBeTruthy();
  fireEvent.press(screen.getByText("Refresh"));
  expect(refresh).toHaveBeenCalledTimes(1);
  show({ ...active, coach: "" });
  screen.rerender(<MyCoach />);
  expect(screen.getByText("Your coach")).toBeTruthy();
  expect(screen.getByText("Disconnect coach")).toBeTruthy();
  expect(screen.getByText("Workout sharing")).toBeTruthy();
});

test("outstanding assignments do not hide the next booked appointment", () => {
  show({
    ...active,
    assignments: [
      { when: Date.UTC(2099, 7, 1), title: "Easy run" },
      { when: Date.UTC(2099, 7, 2), title: "Strength session" },
    ],
  });
  const screen = render(<MyCoach />);
  expect(screen.getByText("Training session")).toBeTruthy();
  expect(screen.getByText("Easy run")).toBeTruthy();
  expect(screen.queryByText("Strength session")).toBeNull();
  fireEvent.press(screen.getByText("Show more (1)"));
  expect(screen.getByText("Strength session")).toBeTruthy();
  expect(submit).not.toHaveBeenCalled();
});

test("an old overdue assignment never displaces the next one", () => {
  show({
    ...active,
    assignments: [
      { when: Date.UTC(2020, 0, 1), title: "Old overdue" },
      { when: Date.UTC(2099, 7, 4), title: "Upper body" },
    ],
  });
  const screen = render(<MyCoach />);
  expect(screen.getByText("Upper body")).toBeTruthy();
  expect(screen.queryByText("Old overdue")).toBeNull();
});
