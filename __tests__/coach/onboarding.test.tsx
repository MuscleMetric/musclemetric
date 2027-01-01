import React from "react";
import { Alert } from "react-native";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import Coach from "@/features/coach/Coach";
import { createWorkspace } from "@/features/coach/workspace";
import {
  newClient,
  type Client,
  type Slot,
  type Workspace,
} from "@/features/coach/model";

const mockRouter = {
  canGoBack: () => true,
  back: jest.fn(),
  replace: jest.fn(),
};
const mockHistory = jest.fn();
let mockSaved: Workspace;
let mockOffline: boolean;
let mockRevision: number;

jest.mock("@react-native-async-storage/async-storage", () => ({}));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: jest.requireActual("react-native").View,
  SafeAreaView: jest.requireActual("react-native").View,
}));
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("@/lib/authContext", () => ({
  useAuth: () => ({ session: { user: { id: "owner" } } }),
}));
jest.mock("@/lib/useAppTheme", () => ({
  useAppTheme: () => ({ scheme: "light" }),
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/app/features/history/data/useHistoryList", () => ({
  useHistoryList: () => mockHistory(),
}));
jest.mock("@/app/features/history/data/useWorkoutHistoryDetail", () => ({
  useWorkoutHistoryDetail: jest.fn(),
}));
jest.mock("@/features/coach/store", () => ({
  ...jest.requireActual("@/features/coach/store"),
  loadWorkspace: async () => ({
    workspace: JSON.parse(JSON.stringify(mockSaved)),
    revision: mockRevision,
  }),
  persist: async (owner: string, revision: number, workspace: Workspace) => {
    if (owner !== "owner" || revision !== mockRevision)
      throw Error("Wrong owner or stale revision");
    if (mockOffline) throw Error("Offline");
    mockSaved = JSON.parse(JSON.stringify(workspace));
    return { workspace: mockSaved, revision: ++mockRevision };
  },
}));

beforeEach(() => {
  mockSaved = createWorkspace("MuscleMetric");
  mockOffline = false;
  mockRevision = 1;
  mockHistory.mockReturnValue({ items: [] });
});
afterEach(() => {
  jest.restoreAllMocks();
});

async function openClients() {
  render(<Coach />);
  fireEvent.press(await screen.findByRole("tab", { name: "Clients" }));
}
function tap(label: string) {
  fireEvent.press(screen.getByText(label));
}
async function fillIntake(client: Client) {
  fireEvent.press(await screen.findByText("Complete as client"));
  const required = client.intake.questions.filter((q) => q.endsWith("*"));
  expect(required.length).toBeGreaterThan(0);
  required.forEach((question, i) => {
    fireEvent.changeText(
      screen.getByPlaceholderText(question),
      "Response " + (i + 1),
    );
  });
}

async function confirmRemoval() {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const initial = mockRevision;
  tap("Remove client");
  const confirm = alert.mock.calls
    .at(-1)?.[2]
    ?.find((button) => button.text === "Remove client");
  expect(confirm?.onPress).toBeDefined();
  expect(mockRevision).toBe(initial);
  await act(async () => {
    confirm?.onPress?.();
  });
  await waitFor(() => expect(mockRevision).toBe(initial + 1));
}

test("a clean workspace lets MuscleMetric book without any sample data or payment controls", async () => {
  expect(mockSaved.clients).toEqual([
    expect.objectContaining({
      id: "self",
      name: "MuscleMetric",
      status: "Active",
      goals: [],
      sessions: [],
      checks: [],
      notes: [],
    }),
  ]);
  expect(mockSaved.slots).toEqual([]);
  expect(mockSaved.plans).toEqual([]);
  expect(mockSaved.programmes ?? []).toEqual([]);
  const billing = /payment|credit|price|bundle|£/i;
  await openClients();
  expect(screen.queryByText(billing)).toBeNull();
  tap("MuscleMetric");
  expect(mockHistory).not.toHaveBeenCalled();
  tap("View my own history");
  expect(mockHistory).toHaveBeenCalled();
  tap("Bookings");
  expect(screen.queryByText(billing)).toBeNull();
  tap("Book session");
  expect(screen.queryByText(billing)).toBeNull();
  fireEvent.changeText(
    screen.getByPlaceholderText("Service"),
    "Strength session",
  );
  fireEvent.press(screen.getAllByText("Book session").at(-1)!);
  expect(await screen.findByText("Strength session")).toBeTruthy();
  expect(mockSaved.slots).toEqual([
    expect.objectContaining({
      client: "self",
      state: "Booked",
      service: "Strength session",
    }),
  ]);
  expect(mockSaved.slots[0]).not.toHaveProperty("price");
  expect(mockSaved.slots[0]).not.toHaveProperty("bundle");
  expect(screen.queryByText(billing)).toBeNull();
  screen.unmount();
  await openClients();
  tap("Booked");
  tap("MuscleMetric");
  tap("Bookings");
  tap("Booked");
  expect(screen.getByText(/Strength session/)).toBeTruthy();
});

test("the owner completes intake and retries a failed submission without losing responses or duplicating the client", async () => {
  await openClients();
  tap("MuscleMetric");
  tap("Start intake");
  await fillIntake(mockSaved.clients[0]);
  mockOffline = true;
  tap("Submit response");
  expect(await screen.findByText("Offline")).toBeTruthy();
  expect(screen.getByDisplayValue("Response 1")).toBeTruthy();
  expect(mockSaved.clients[0].answers).toBeUndefined();
  mockOffline = false;
  tap("Submit response");
  const accept = await screen.findByText("Accept as coach");
  expect(mockSaved.clients[0]).toMatchObject({
    status: "Active",
    intakeReview: true,
  });
  fireEvent.press(accept);
  expect(await screen.findByText("Overview")).toBeTruthy();
  expect(mockSaved.clients).toHaveLength(1);
  expect(mockSaved.clients[0].intakeReview).toBeFalsy();
  expect(mockSaved.clients[0]).toMatchObject({
    id: "self",
    status: "Active",
    answers: expect.arrayContaining(["Response 1"]),
  });
  screen.unmount();
  await openClients();
  tap("MuscleMetric");
  tap("Bookings");
  expect(screen.getByText("Book session")).toBeTruthy();
});

test("a new client stays pending through submission and becomes bookable after coach review", async () => {
  const original = mockSaved.clients[0];
  await openClients();
  tap("Add client");
  fireEvent.changeText(screen.getByPlaceholderText("Full name"), "New member");
  fireEvent.changeText(
    screen.getByPlaceholderText("Main focus"),
    "Consistency",
  );
  tap("Create intake");
  await waitFor(() => expect(mockSaved.clients).toHaveLength(2));
  const pending = mockSaved.clients.find((c) => c.name === "New member")!;
  expect(pending.status).toBe("Pending");
  expect(screen.queryByText("Accept as coach")).toBeNull();
  await fillIntake(pending);
  tap("Submit response");
  const accept = await screen.findByText("Accept as coach");
  expect(mockSaved.clients.find((c) => c.id === pending.id)).toMatchObject({
    status: "Pending",
    answers: expect.arrayContaining(["Response 1"]),
  });
  fireEvent.press(accept);
  expect(await screen.findByText("Overview")).toBeTruthy();
  tap("Bookings");
  expect(screen.getByText("Book session")).toBeTruthy();
  expect(mockSaved.clients.find((c) => c.id === pending.id)?.status).toBe(
    "Active",
  );
  expect(mockSaved.clients.find((c) => c.id === "self")).toEqual(original);
  expect(mockHistory).not.toHaveBeenCalled();
});

test("confirmed removal cancels only the client's upcoming sessions and reactivation keeps their history", async () => {
  const self = mockSaved.clients[0];
  self.notes.push("Existing coaching note");
  const other = newClient(
    "Other member",
    "Online",
    "Strength",
    mockSaved.forms[0],
  );
  other.status = "Active";
  mockSaved.clients.push(other);
  const booking = (id: string, client: string, days: number): Slot => ({
    id,
    series: id,
    client,
    when: Date.now() + days * 86400000,
    minutes: 45,
    state: "Booked",
    location: "Studio",
    service: "PT session",
  });
  const past = booking("past", self.id, -1);
  const upcoming = booking("future", self.id, 1);
  const unrelated = booking("other", other.id, 2);
  mockSaved.slots = [past, upcoming, unrelated];
  await openClients();
  tap("MuscleMetric");
  await confirmRemoval();
  expect(mockSaved.clients.find((c) => c.id === "self")?.status).toBe("Former");
  expect(mockSaved.slots).toEqual(
    expect.arrayContaining([past, { ...upcoming, cancelled: true }, unrelated]),
  );
  fireEvent.press(screen.getByRole("tab", { name: "Clients" }));
  expect(screen.getByText("Other member")).toBeTruthy();
  expect(screen.queryByText("MuscleMetric")).toBeNull();
  for (const filter of ["Active", "Booked", self.mode, "All"]) {
    tap(filter);
    expect(screen.queryByText("MuscleMetric")).toBeNull();
  }
  screen.unmount();
  await openClients();
  tap("Active");
  expect(screen.queryByText("MuscleMetric")).toBeNull();
  tap("Former");
  tap("MuscleMetric");
  tap("Reactivate client");
  await waitFor(() =>
    expect(mockSaved.clients.find((c) => c.id === "self")?.status).toBe(
      "Active",
    ),
  );
  expect(mockSaved.clients.find((c) => c.id === "self")?.notes).toEqual(
    self.notes,
  );
  expect(mockSaved.slots.find((s) => s.id === "future")?.cancelled).toBe(true);
});

test("restoring a removed pending client cannot skip coach approval", async () => {
  const pending = newClient(
    "New member",
    "Online",
    "Strength",
    mockSaved.forms[0],
  );
  mockSaved.clients.push(pending);
  await openClients();
  tap(pending.name);
  await confirmRemoval();
  screen.unmount();
  await openClients();
  tap("Former");
  tap(pending.name);
  tap("Reactivate client");
  await waitFor(() =>
    expect(mockSaved.clients.find((c) => c.id === pending.id)?.status).toBe(
      "Pending",
    ),
  );
  expect(screen.queryByText("Book session")).toBeNull();
});

test("removing a client on Today closes their intake saved on the Clients tab", async () => {
  await openClients();
  tap("MuscleMetric");
  tap("Start intake");
  expect(screen.getByText("Complete as client")).toBeTruthy();
  fireEvent.press(screen.getByRole("tab", { name: "Today" }));
  tap("MuscleMetric");
  await confirmRemoval();
  fireEvent.press(screen.getByRole("tab", { name: "Clients" }));
  expect(screen.queryByText("Complete as client")).toBeNull();
  expect(screen.queryByText("MuscleMetric")).toBeNull();
  tap("Former");
  expect(screen.getByText("MuscleMetric")).toBeTruthy();
});

test("the owner can configure their own intake before answering and reopen it without changing the library", async () => {
  const original = JSON.stringify(mockSaved.forms);
  await openClients();
  tap("MuscleMetric");
  tap("Start intake");
  tap("Intake setup");
  tap("Online");
  fireEvent.press(screen.getAllByText("Getting started").at(-1)!);
  tap("Weekly reflection");
  fireEvent.changeText(screen.getByPlaceholderText("Main focus"), "Endurance");
  tap("Save changes");
  await waitFor(() => expect(mockRevision).toBe(2));
  screen.unmount();
  await openClients();
  tap("MuscleMetric");
  expect(screen.getByText("Endurance")).toBeTruthy();
  tap("Start intake");
  expect(screen.getByText("Weekly reflection")).toBeTruthy();
  expect(mockSaved.clients[0].mode).toBe("Online");
  expect(JSON.stringify(mockSaved.forms)).toBe(original);
});

test("failed removal leaves the client and intake stack accessible", async () => {
  await openClients();
  tap("MuscleMetric");
  tap("Start intake");
  fireEvent.press(screen.getByRole("tab", { name: "Today" }));
  tap("MuscleMetric");
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  mockOffline = true;
  tap("Remove client");
  const confirm = alert.mock.calls
    .at(-1)?.[2]
    ?.find((b) => b.text === "Remove client");
  await act(async () => {
    confirm!.onPress!();
  });
  expect(alert).toHaveBeenCalledWith("Couldn’t save", "Offline");
  expect(mockRevision).toBe(1);
  expect(mockSaved.clients[0].status).toBe("Active");
  fireEvent.press(screen.getByRole("tab", { name: "Clients" }));
  expect(screen.getByText("Complete as client")).toBeTruthy();
});

test("existing clients can train immediately, receive sessions and complete intake later", async () => {
  await openClients();
  tap("Add client");
  tap("Existing client");
  expect(screen.queryByPlaceholderText("Main focus")).toBeNull();
  fireEvent.changeText(
    screen.getByPlaceholderText("Full name"),
    "Jordan Example",
  );
  tap("Create client");
  await screen.findByText("Start intake");
  const client = mockSaved.clients[1];
  expect(client).toMatchObject({
    status: "Active",
    focus: "",
    name: "Jordan Example",
  });
  expect(client.answers).toBeUndefined();
  expect(mockHistory).not.toHaveBeenCalled();
  tap("Sessions remaining");
  tap("Add sessions");
  fireEvent.changeText(screen.getByPlaceholderText("Number of sessions"), "4");
  mockOffline = true;
  fireEvent.press(screen.getAllByText("Add sessions").at(-1)!);
  await screen.findByText("Offline");
  expect(mockSaved.clients[1].sessionLedger).toBeUndefined();
  mockOffline = false;
  fireEvent.press(screen.getAllByText("Add sessions").at(-1)!);
  await screen.findByText("4 sessions remaining");
  tap("Book session");
  fireEvent.press(screen.getAllByText("Book session").at(-1)!);
  await waitFor(() => expect(mockSaved.slots[0]?.client).toBe(client.id));
  screen.unmount();
  await openClients();
  tap(client.name);
  tap("4 sessions remaining");
  await screen.findByText("1 reserved · 3 available");
  expect(mockSaved.clients[0].sessionLedger).toBeUndefined();
  expect(mockSaved.clients[1].sessionLedger).toHaveLength(1);
});
