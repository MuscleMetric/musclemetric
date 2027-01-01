import React from "react";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import Coach from "@/features/coach/Coach";
import { seed } from "@/test-support/coach";
import { midnight, shift } from "@/features/coach/model";
import { loadWorkspace } from "@/features/coach/store";

const mockRouter = {
  back: jest.fn(),
  canGoBack: () => true,
  replace: jest.fn(),
};
let mockUser: string | undefined;
let clientId: string;
const mockQuery = {
  select: jest.fn(),
  eq: jest.fn(),
  update: jest.fn(),
  maybeSingle: jest.fn(),
};
const mockRpc = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: React.EffectCallback) =>
    jest.requireActual("react").useEffect(effect, [effect]),
}));
jest.mock("@/lib/authContext", () => ({
  useAuth: () => ({ session: mockUser ? { user: { id: mockUser } } : null }),
}));
jest.mock("@/lib/useAppTheme", () => ({
  useAppTheme: () => ({ scheme: "light" }),
}));
jest.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => mockQuery,
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("expo-linear-gradient", () => ({
  LinearGradient: jest.requireActual("react-native").View,
}));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: jest.requireActual("react-native").View,
  SafeAreaView: jest.requireActual("react-native").View,
}));
jest.mock("@react-native-community/datetimepicker", () => () => null);

beforeEach(() => {
  mockUser = "owner";
  mockRpc.mockResolvedValue({ data: null });
  mockQuery.select.mockReturnThis();
  mockQuery.eq.mockReturnThis();
  mockQuery.update.mockReturnThis();
  const workspace = seed();
  clientId = workspace.clients[1].id;
  mockQuery.maybeSingle.mockResolvedValue({
    data: { revision: 7, workspace },
  });
});

test.each([
  ["incomplete v1 payload", { version: 1 }],
  ["previously edited workspace with no content", {}],
  ["missing personal client", { ...seed(), clients: [] }],
])("rejects %s without writing demo data over it", async (_, workspace) => {
  mockQuery.maybeSingle.mockResolvedValueOnce({
    data: { revision: 7, workspace },
  });
  await expect(loadWorkspace("owner")).rejects.toThrow();
  expect(mockQuery.update).not.toHaveBeenCalled();
});

test("a late workspace result cannot open Coach after switching to an unapproved account", async () => {
  let finish!: (value: unknown) => void;
  mockQuery.maybeSingle
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    )
    .mockResolvedValueOnce({ data: null });
  const r = render(<Coach />);
  mockUser = "other";
  await act(async () => r.rerender(<Coach />));
  await act(async () => finish({ data: { revision: 7, workspace: seed() } }));
  expect(r.queryAllByText("Maya Bennett")).toHaveLength(0);
  expect(mockRouter.replace).toHaveBeenCalled();
  expect(mockRpc).not.toHaveBeenCalled();
});

test("signing out removes an open private note without persisting it", async () => {
  const r = render(<Coach />);
  fireEvent.press(await r.findByText("Discomfort reported"));
  fireEvent.press(r.getByText("Notes"));
  fireEvent.press(r.getByText("Add private note"));
  fireEvent.changeText(r.getByPlaceholderText("Note"), "Unsaved private text");
  mockUser = undefined;
  r.rerender(<Coach />);
  expect(r.queryByDisplayValue("Unsaved private text")).toBeNull();
  expect(mockQuery.update).not.toHaveBeenCalled();
  expect(mockRpc.mock.calls).toEqual([
    ["coach_client_connection_v1", { p_user_id: "owner", p_client_id: clientId }],
  ]);
});

test("a double tap on the same client needs just one back action", async () => {
  const r = render(<Coach />);
  const maya = await r.findByText("Discomfort reported");
  act(() => {
    fireEvent.press(maya);
    fireEvent.press(maya);
  });
  fireEvent.press(r.getByLabelText("Back"));
  expect(r.queryByLabelText("Back")).toBeNull();
  expect(r.getByText("MuscleMetric")).toBeTruthy();
  expect(mockRpc.mock.calls).toEqual([
    ["coach_client_connection_v1", { p_user_id: "owner", p_client_id: clientId }],
  ]);
});

test("self uses the same pending connection without fetching the owner's full history", async () => {
  mockRpc.mockResolvedValueOnce({ data: { status: "pending", workouts: [] } });
  const r = render(<Coach />);
  fireEvent.press(await r.findByText("MuscleMetric"));
  fireEvent.press(r.getByText("Personal connection"));
  expect(await r.findByText("Invitation pending")).toBeTruthy();
  expect(
    r.getByText(/Today, tap Personal mode, then open My Coach/),
  ).toBeTruthy();
  expect(mockRpc.mock.calls).toEqual([
    ["coach_client_connection_v1", { p_user_id: "owner", p_client_id: "self" }],
  ]);
  expect(mockQuery.update).not.toHaveBeenCalled();
});

function page(start: number) {
  return Array.from({ length: 50 }, (_, index) => {
    const i = index + start;
    return {
      workout_history_id: "workout-" + i,
      title: "Workout " + i,
      completed_at: new Date(
        shift(midnight(), -Math.floor(i / 2)),
      ).toISOString(),
      volume_kg: 10,
      sets_count: 1,
      pr_count: 0,
    };
  });
}
test("Personal totals include every session within 28 days and stop paging beyond six weeks", async () => {
  const first = page(0);
  mockRpc
    .mockResolvedValueOnce({ data: { items: first } })
    .mockResolvedValueOnce({ data: { items: page(50) } });
  const r = render(<Coach />);
  fireEvent.press(await r.findByText("MuscleMetric"));
  expect(mockRpc).not.toHaveBeenCalled();
  fireEvent.press(r.getByText("View my own history"));
  await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(2));
  expect(mockRpc).toHaveBeenNthCalledWith(
    2,
    "get_workout_history_feed",
    expect.objectContaining({
      p_cursor_id: first[49].workout_history_id,
      p_cursor_completed_at: first[49].completed_at,
    }),
  );
  expect(r.getByText("56")).toBeTruthy();
  expect(r.getByText("560")).toBeTruthy();
  expect(mockQuery.update).not.toHaveBeenCalled();
});

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));
