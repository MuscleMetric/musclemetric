import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { templateDraft } from "@/features/coach/templateDraft";

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));
import { render, fireEvent, waitFor } from "@testing-library/react-native";
import Coach from "@/features/coach/Coach";
import { seed } from "@/test-support/coach";
import { Workspace } from "@/features/coach/model";
jest.setTimeout(20000);
const mockRouter = {
  back: jest.fn(),
  canGoBack: () => true,
  replace: jest.fn(),
};
let mockSaved: Workspace;
let mockOffline = false;
let mockTheme = "light";
const mockHistory = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: React.EffectCallback) =>
    jest.requireActual("react").useEffect(effect, [effect]),
}));
jest.mock("@/lib/authContext", () => ({
  useAuth: () => ({ session: { user: { id: "owner" } } }),
}));
jest.mock("@/lib/useAppTheme", () => ({
  useAppTheme: () => ({ scheme: mockTheme }),
}));
jest.mock("@/lib/supabase", () => ({ supabase: { rpc: async () => ({ data: null }) } }));
jest.mock("@/features/coach/store", () => ({
  ...jest.requireActual("@/features/coach/store"),
  loadWorkspace: async () => ({ workspace: mockSaved, revision: 1 }),
  persist: async (id: string, revision: number, workspace: Workspace) => {
    if (mockOffline) throw Error("Offline");
    mockSaved = JSON.parse(JSON.stringify(workspace));
    return { workspace: mockSaved, revision: revision + 1 };
  },
}));
jest.mock("@/app/features/history/data/useHistoryList", () => ({
  useHistoryList: () => mockHistory(),
}));
jest.mock("@/app/features/history/data/useWorkoutHistoryDetail", () => ({
  useWorkoutHistoryDetail: () => ({
    data: {
      header: {
        title: "My own session",
        completed_at: new Date().toISOString(),
      },
      stats: { sets_count: 1, volume_kg: 300 },
      exercises: [
        {
          exercise_name: "Assisted pull-up",
          sets: [{ weight_kg: 50, reps: 6 }],
        },
      ],
    },
  }),
}));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("expo-linear-gradient", () => ({
  LinearGradient: require("react-native").View,
}));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: jest.requireActual("react-native").View,
  SafeAreaView: require("react-native").View,
}));
jest.mock("@react-native-community/datetimepicker", () => () => null);
beforeEach(() => {
  const cache = new Map<string, string>();
  jest
    .mocked(AsyncStorage.getItem)
    .mockImplementation(async (key) => cache.get(key) ?? null);
  jest.mocked(AsyncStorage.setItem).mockImplementation(async (key, value) => {
    cache.set(key, value);
  });
  jest.mocked(AsyncStorage.removeItem).mockImplementation(async (key) => {
    cache.delete(key);
  });
  mockSaved = seed();
  mockOffline = false;
  mockHistory.mockReturnValue({
    items: [
      {
        workout_history_id: "real",
        title: "My own session",
        completed_at: new Date().toISOString(),
        volume_kg: 300,
        sets_count: 1,
        pr_count: 0,
      },
    ],
  });
});
test.each(["light", "dark"])(
  "private client journey in %s mode preserves drafts and reopens saved notes",
  async (theme) => {
    mockTheme = theme;
    const r = render(<Coach />);
    fireEvent.press(await r.findByText("Discomfort reported"));
    fireEvent.press(r.getByText("Notes"));
    fireEvent.press(r.getByText("Add private note"));
    fireEvent.changeText(r.getByPlaceholderText("Note"), "Review next week");
    mockOffline = true;
    fireEvent.press(r.getByText("Save changes"));
    expect(await r.findByText("Offline")).toBeTruthy();
    expect(r.getByDisplayValue("Review next week")).toBeTruthy();
    mockOffline = false;
    fireEvent.press(r.getByText("Save changes"));
    await waitFor(() => expect(r.queryByText("Save changes")).toBeNull());
    expect(mockHistory).not.toHaveBeenCalled();
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    r.unmount();
    const next = render(<Coach />);
    fireEvent.press(await next.findByText("Discomfort reported"));
    fireEvent.press(next.getByText("Notes"));
    expect(next.getByText(/Review next week/)).toBeTruthy();
    expect(next.queryByText("Personal mode")).toBeNull();
    fireEvent.press(next.getByRole("tab", { name: "Today" }));
    fireEvent.press(next.getByRole("button", { name: "Personal mode" }));
    expect(mockRouter.back).toHaveBeenCalled();
  },
);
test("links a personal result only to the self assignment, keeping the prescription intact", async () => {
  const r = render(<Coach />);
  fireEvent.press(await r.findByText("MuscleMetric"));
  expect(mockHistory).not.toHaveBeenCalled();
  fireEvent.press(r.getByText("View my own history"));
  expect(r.getByText("My own session")).toBeTruthy();
  fireEvent.press(r.getByText("Training"));
  fireEvent.press(r.getByText("Assign workout"));
  fireEvent.press(r.getAllByText("Assign workout").at(-1)!);
  fireEvent.press(await r.findByText("Link a Personal workout"));
  fireEvent.press(r.getByText("My own session"));
  fireEvent.press(r.getByText("Match exercises"));
  fireEvent.press(r.getByText("Link to Coach only"));
  expect(await r.findByText(/Ready to review/)).toBeTruthy();
  const [self, ...others] = mockSaved.clients;
  expect(self.sessions[0].historyId).toBe("real");
  expect(self.sessions[0].results?.[0].actual).toContain("50 kg");
  expect(self.sessions[0].plan.exercises).toEqual(mockSaved.plans[0].exercises);
  expect(JSON.stringify(others)).not.toContain("My own session");
  fireEvent.press(r.getByText("Mark reviewed"));
  await waitFor(() =>
    expect(mockSaved.clients[0].sessions[0].reviewed).toBe(true),
  );
});

test("assigns a complete repeating programme without changing library workouts", async () => {
  const original = JSON.stringify(mockSaved.plans);
  const r = render(<Coach />);
  fireEvent.press(await r.findByText("Library"));
  fireEvent.press(r.getByText("Programmes"));
  fireEvent.press(r.getByText("Assign"));
  fireEvent.press(r.getByText("Schedule programme"));
  expect(await r.findByText("Coach workouts")).toBeTruthy();
  expect(mockSaved.clients[0].sessions).toHaveLength(12);
  expect(JSON.stringify(mockSaved.plans)).toBe(original);
  fireEvent.press(r.getByLabelText("Back"));
  expect(r.getByText("Strength foundations")).toBeTruthy();
});
test("reviews a pending intake before activation and returns to the client", async () => {
  const r = render(<Coach />);
  fireEvent.press(await r.findByText("Clients"));
  fireEvent.press(r.getByText("Sam Brooks"));
  fireEvent.press(r.getByText("Review intake"));
  fireEvent.press(r.getByText("Accept as coach"));
  expect(await r.findByText("Overview")).toBeTruthy();
  expect(mockSaved.clients.find((c) => c.name === "Sam Brooks")?.status).toBe(
    "Active",
  );
});
test("supports a non-numeric goal and preserves the client section across tabs", async () => {
  const r = render(<Coach />);
  fireEvent.press(await r.findByText("MuscleMetric"));
  fireEvent.press(r.getByText("+ Add goal"));
  fireEvent.changeText(r.getByPlaceholderText("Goal"), "Build confidence");
  fireEvent.press(r.getByText("Milestone"));
  fireEvent.changeText(
    r.getByPlaceholderText("What will success look like?"),
    "Set up the rack independently",
  );
  fireEvent.press(r.getByText("Save changes"));
  expect(await r.findByText("Build confidence")).toBeTruthy();
  expect(mockSaved.clients[0].goals[0].milestone).toBe(
    "Set up the rack independently",
  );
  fireEvent.press(r.getByText("Notes"));
  fireEvent.press(r.getByText("Library"));
  fireEvent.press(r.getByText("Today"));
  expect(r.getByText("Add private note")).toBeTruthy();
});
test("a late check-in skips missed weeks and remains available for the coach to review", async () => {
  const client = mockSaved.clients[1];
  const check = client.checks[0];
  check.due = new Date().setDate(new Date().getDate() - 22);
  const r = render(<Coach />);
  fireEvent.press(await r.findByText("Clients"));
  fireEvent.press(r.getByText(client.name));
  fireEvent.press(r.getByText("Check-ins"));
  fireEvent.press(r.getByText(check.form.title));
  fireEvent.press(r.getByText("Respond as client"));
  fireEvent.changeText(
    r.getByPlaceholderText(check.form.questions[0]),
    "Improving",
  );
  fireEvent.press(r.getByText("Submit response"));
  await waitFor(() => expect(mockSaved.clients[1].checks).toHaveLength(2));
  const [next, review] = mockSaved.clients[1].checks;
  expect(next.due).toBeGreaterThan(Date.now());
  expect(new Date(next.due).getDay()).toBe(new Date(check.due).getDay());
  expect(review.answers?.[0]).toBe("Improving");
  expect(r.getByText(/Review response/)).toBeTruthy();
});

test("a trainer can locate the last booked client in a 50-client roster", async () => {
  const client = mockSaved.clients[1];
  const roster = Array.from({ length: 50 }, (_, i) => ({
    ...client,
    id: "demo-" + i,
    name: "Member " + (i + 1),
  }));
  mockSaved.clients = [mockSaved.clients[0], ...roster];
  mockSaved.slots = roster.flatMap((c) =>
    Array.from({ length: 16 }, (_, i) => ({
      ...mockSaved.slots[0],
      client: c.id,
      id: c.id + "-" + i,
      when: Date.now() + 86400000 * (i + 1),
    })),
  );
  const r = render(<Coach />);
  fireEvent.press(await r.findByText("Clients"));
  fireEvent.press(r.getByText("Booked"));
  fireEvent.changeText(
    r.getByPlaceholderText("Search name or focus"),
    "member 50",
  );
  expect(r.queryByText("Member 49")).toBeNull();
  fireEvent.press(r.getByText("Member 50"));
  expect(r.getByText("Overview")).toBeTruthy();
  fireEvent.press(r.getByLabelText("Back"));
  expect(r.getByDisplayValue("member 50")).toBeTruthy();
  expect(mockHistory).not.toHaveBeenCalled();
});

test("reuses only the mode and library questionnaire for a fresh pending client", async () => {
  const source = mockSaved.clients[1];
  source.intake = { ...mockSaved.forms[1], questions: ["Private amendment"] };
  source.answers = ["Private answer"];
  source.notes = ["Private note"];
  const r = render(<Coach />);
  fireEvent.press(await r.findByText("Clients"));
  fireEvent.press(r.getByText(source.name));
  expect(r.getByText("Current 10 kg assistance")).toBeTruthy();
  expect(r.getByText("Target 0 kg assistance")).toBeTruthy();
  fireEvent.press(r.getByText("Reuse intake setup"));
  fireEvent.changeText(r.getByPlaceholderText("Full name"), "Example Member");
  fireEvent.changeText(r.getByPlaceholderText("Main focus"), "Conditioning");
  fireEvent.press(r.getByText("Create intake"));
  expect(await r.findByText("Complete as client")).toBeTruthy();
  const client = mockSaved.clients.at(-1)!;
  expect(client).toMatchObject({
    mode: source.mode,
    intake: mockSaved.forms[1],
    status: "Pending",
    notes: [],
    goals: [],
    checks: [],
    sessions: [],
  });
  expect(client.answers).toBeUndefined();
  expect(client.id).not.toBe(source.id);
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
});

test("recovers interrupted library edits for the same owner and revision, then clears on save", async () => {
  const r = render(<Coach />);
  fireEvent.press(await r.findByText("Library"));
  fireEvent.press(r.getByText("New workout"));
  fireEvent.changeText(r.getByPlaceholderText("Template name"), "Recovery day");
  r.unmount();
  const fields = [{ key: "title", label: "Template name" }];
  expect(
    await templateDraft("other", 1, "workout:new:").read(fields),
  ).toBeUndefined();
  expect(
    await templateDraft("owner", 2, "workout:new:").read(fields),
  ).toBeUndefined();
  expect(
    await templateDraft("owner", 1, "form:new:").read(fields),
  ).toBeUndefined();
  const next = render(<Coach />);
  fireEvent.press(await next.findByText("Library"));
  fireEvent.press(next.getByText("New workout"));
  expect(await next.findByDisplayValue("Recovery day")).toBeTruthy();
  fireEvent.press(next.getByText("Create template"));
  expect(await next.findByText("Recovery day")).toBeTruthy();
  expect(
    await templateDraft("owner", 1, "workout:new:").read(fields),
  ).toBeUndefined();
});
