import React from "react";
import { AppState } from "react-native";
import { act, fireEvent, render } from "@testing-library/react-native";
import MyCoachRoute from "@/app/my-coach";
import { MyCoachEntry } from "@/features/myCoach/MyCoachEntry";
import { ClientConnection } from "@/features/coach/ClientConnection";

let mockUser: string | null;
const mockRpc = jest.fn();
const mockPush = jest.fn();
const mockStore = new Map<string, string>();
// Plain functions, so restoreAllMocks cannot strip their behaviour.
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: async (key: string) => mockStore.get(key) ?? null,
  setItem: async (key: string, value: string) => void mockStore.set(key, value),
  removeItem: async (key: string) => void mockStore.delete(key),
}));
jest.mock("@/lib/authContext", () => ({
  useAuth: () => ({ session: mockUser && { user: { id: mockUser } } }),
}));
jest.mock("@/lib/supabase", () => ({
  supabase: { rpc: (...args: unknown[]) => mockRpc(...args) },
}));
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: React.EffectCallback) =>
    jest.requireActual("react").useEffect(effect, [effect]),
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: jest.requireActual("react-native").View,
}));
jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock(
  "@/app/features/workouts/live/session/useActiveWorkoutSession",
  () => ({
    useActiveWorkoutSession: () => ({ hasActiveWorkout: false }),
  }),
);

const invite = {
  id: "i1",
  status: "pending",
  coach: "testcoach",
  revision: 0,
  expiresAt: new Date(Date.now() + 86400000).toISOString(),
  sharing: { strength: false, cardio: false, history: "connection" },
  bookings: [],
  assignments: [],
};
beforeEach(() => {
  mockStore.clear();
  mockUser = "recipient";
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test.each([true, false])(
  "Personal entry (home=%s) only opens My Coach when invited",
  async (home) => {
    mockRpc
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ data: invite });
    const r = render(<MyCoachEntry home={home} />);
    await act(async () => {});
    expect(r.queryByText("My Coach")).toBeNull();
    r.unmount();
    const next = render(<MyCoachEntry home={home} />);
    fireEvent.press(await next.findByText("Review invitation"));
    expect(mockPush).toHaveBeenCalledWith("/my-coach");
  },
);

test("accept uses the signed-in recipient and displayed revision exactly once, then reopens saved settings", async () => {
  const connected = {
    ...invite,
    status: "active",
    revision: 1,
    sharing: { strength: true, cardio: false, history: "four_weeks" },
  };
  mockRpc
    .mockResolvedValueOnce({ data: invite })
    .mockResolvedValueOnce({ error: null })
    .mockResolvedValue({ data: connected });
  const r = render(<MyCoachRoute />);
  fireEvent(
    await r.findByLabelText("Share strength summaries"),
    "valueChange",
    true,
  );
  fireEvent.press(r.getByText("Last 4 weeks"));
  const accept = r.getByText("Accept invitation");
  await act(async () => {
    fireEvent.press(accept);
    fireEvent.press(accept);
  });
  expect(mockRpc.mock.calls).toEqual([
    ["my_coach_v1", { p_user_id: "recipient" }],
    [
      "respond_to_coach_v1",
      {
        p_id: "i1",
        p_revision: 0,
        p_user_id: "recipient",
        p_action: "accept",
        p_strength: true,
        p_cardio: false,
        p_history: "four_weeks",
      },
    ],
    ["my_coach_v1", { p_user_id: "recipient" }],
  ]);
  expect(r.getByText("Connected")).toBeTruthy();
  r.unmount();
  const next = render(<MyCoachRoute />);
  expect(await next.findByLabelText("Share strength summaries")).toHaveProp(
    "value",
    true,
  );
  expect(next.getByLabelText("Last 4 weeks")).toHaveProp(
    "accessibilityState",
    expect.objectContaining({
      checked: true,
    }),
  );
});

test("failed writes keep draft consent and account changes drop the invitation", async () => {
  mockRpc
    .mockResolvedValueOnce({ data: invite })
    .mockRejectedValueOnce(Error("offline"))
    .mockResolvedValue({ data: null });
  const r = render(<MyCoachRoute />);
  fireEvent(
    await r.findByLabelText("Share cardio summaries"),
    "valueChange",
    true,
  );
  fireEvent.press(r.getByText("Accept invitation"));
  expect(await r.findByText(/Couldn’t confirm/)).toBeTruthy();
  expect(r.getByLabelText("Share cardio summaries")).toHaveProp("value", true);
  mockUser = "other";
  r.rerender(<MyCoachRoute />);
  expect(r.queryByText("@testcoach")).toBeNull();
  expect(await r.findByText("No coach connected")).toBeTruthy();
  expect(mockRpc).toHaveBeenLastCalledWith("my_coach_v1", {
    p_user_id: "other",
  });
});

test("a late invitation response never appears after switching accounts", async () => {
  let resolve!: (result: unknown) => void;
  mockRpc
    .mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    )
    .mockResolvedValue({ data: null });
  const r = render(<MyCoachRoute />);
  mockUser = "other";
  r.rerender(<MyCoachRoute />);
  await act(async () => resolve({ data: invite }));
  expect(r.queryByText("@testcoach")).toBeNull();
  expect(r.getByText("No coach connected")).toBeTruthy();
});

test("an open Coach view clears revoked history without writing it to the roster", async () => {
  jest.useFakeTimers();
  mockRpc
    .mockResolvedValueOnce({
      data: {
        status: "active",
        sharing: { ...invite.sharing, strength: true },
        workouts: [
          {
            when: Date.now(),
            title: "Shared training",
            sets: 3,
            distance: null,
          },
        ],
      },
    })
    .mockResolvedValue({ data: null });
  const r = render(<ClientConnection ownerId="trainer" clientId="existing" />);
  await act(async () => {});
  expect(r.getByText("Shared training")).toBeTruthy();
  expect(mockRpc).toHaveBeenCalledWith("coach_client_connection_v1", {
    p_user_id: "trainer",
    p_client_id: "existing",
  });
  await act(async () => {
    jest.advanceTimersByTime(5000);
  });
  expect(r.queryByText("Shared training")).toBeNull();
  expect(r.getByText("No Personal account connected.")).toBeTruthy();
});

test("foreground revalidation keeps the recipient’s unsaved sharing choice", async () => {
  const events = jest.spyOn(AppState, "addEventListener");
  const connected = {
    ...invite,
    status: "active",
    revision: 1,
    sharing: { ...invite.sharing, cardio: true },
  };
  let finish!: (value: unknown) => void;
  mockRpc.mockResolvedValueOnce({ data: connected }).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const r = render(<MyCoachRoute />);
  fireEvent(
    await r.findByLabelText("Share cardio summaries"),
    "valueChange",
    false,
  );
  const resume = events.mock.calls.find(([name]) => name === "change")![1];
  act(() => resume("active"));
  expect(r.queryByText("Save sharing")).toBeNull();
  await act(async () => finish({ data: connected }));
  expect(r.getByLabelText("Share cardio summaries")).toHaveProp("value", false);
  expect(r.getByText("Save sharing")).toBeTruthy();
});

test("connection errors stay hidden from accounts that never had a coach", async () => {
  mockRpc.mockResolvedValue({ error: Error("offline") });
  const r = render(<MyCoachEntry />);
  await act(async () => {});
  expect(r.queryByText("My Coach")).toBeNull();
});

test("a known connection shows the error and stays visible while refreshing", async () => {
  const events = jest.spyOn(AppState, "addEventListener");
  mockRpc.mockResolvedValueOnce({ data: invite });
  const r = render(<MyCoachEntry />);
  await r.findByText("Review invitation");
  let finish!: (value: unknown) => void;
  mockRpc.mockReturnValueOnce(new Promise((done) => (finish = done)));
  act(() => events.mock.calls.find(([name]) => name === "change")![1]("active"));
  expect(r.getByText("My Coach")).toBeTruthy();
  await act(async () => finish({ error: Error("offline") }));
  expect(r.getByText("Check connection")).toBeTruthy();
});
