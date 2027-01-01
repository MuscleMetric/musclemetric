import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Clients, Detail } from "@/features/coach/Clients";
import { Context, type Page, type Store } from "@/features/coach/store";
import { type Workspace, type Client, midnight } from "@/features/coach/model";
import { seed } from "@/test-support/coach";

jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock("@/lib/authContext", () => ({}));
jest.mock("@/lib/supabase", () => ({}));
jest.mock("expo-router", () => ({}));
jest.mock("@/features/coach/History", () => ({
  PersonalHistory: () => null,
  Trend: () => null,
}));
jest.mock("@/features/coach/Library", () => ({ useAssign: () => jest.fn() }));
jest.mock("@/features/coach/Calendar", () => ({
  SlotRow: () => null,
  useBooking: () => jest.fn(),
}));

function setup(w: Workspace, initial: Page) {
  const open = jest.fn();
  const update = jest.fn();
  function App() {
    const [page, setPage] = React.useState(initial);
    const [workspace, setWorkspace] = React.useState(w);
    const value: Store = {
      w: workspace,
      page,
      open,
      remember: (patch) => setPage((p) => ({ ...p, ...patch })),
      update: async (c: Client) => {
        update(c);
        setWorkspace((prev) => ({
          ...prev,
          clients: prev.clients.map((client) =>
            client.id === c.id ? c : client,
          ),
        }));
      },
      save: jest.fn(),
      edit: jest.fn(),
      back: jest.fn(),
      busy: false,
      run: jest.fn(),
    };
    return (
      <Context.Provider value={value}>
        {page.screen === "Client" ? <Detail /> : <Clients />}
      </Context.Provider>
    );
  }
  render(<App />);
  return { open, update };
}
function press(label: string) {
  fireEvent.press(screen.getByText(label));
}
test("the roster searches goals and programme names, filters today's open appointments and sorts pinned clients first", () => {
  const w = seed(),
    client = w.clients[1];
  client.sessions[0].programme = "Shoulder mobility";
  w.slots[0].when = midnight();
  w.slots[0].minutes = 24 * 60;
  w.slots.push({
    ...w.slots[0],
    id: "already-done",
    client: "self",
    attendedAt: Date.now(),
  });
  const { open, update } = setup(w, { screen: "Clients" });
  const search = screen.getByLabelText(
    "Search by name, focus, goal or programme",
  );
  for (const text of ["PULL-UP", "mobility"]) {
    fireEvent.changeText(search, text);
    expect(screen.getByText(client.name)).toBeTruthy();
    expect(screen.queryByText("MuscleMetric")).toBeNull();
  }
  fireEvent.changeText(search, "");
  press("Today");
  expect(screen.getByText(client.name)).toBeTruthy();
  expect(screen.queryByText("MuscleMetric")).toBeNull();
  press("All");
  fireEvent(screen.getByText("MuscleMetric"), "longPress");
  expect(update).toHaveBeenCalledWith(
    expect.objectContaining({ id: "self", pinned: true }),
  );
  expect(
    screen.getAllByText(/^(MuscleMetric|Maya Bennett)$/)[0],
  ).toHaveTextContent("MuscleMetric");
  press("To review");
  press(client.name);
  expect(open).toHaveBeenCalledWith({
    screen: "Client",
    client: client.id,
    id: "Training",
  });
});

test("profile counts explicit attendance once, links to preparation, opens live coaching and keeps private notes under coach control", () => {
  const w = seed(),
    client = w.clients[1],
    session = client.sessions[0];
  client.notes = ["14 October\nCheck shoulder mobility"];
  const live = { id: "live", started: Date.now(), seconds: 60, exercises: [] };
  session.live = { ...live, slotId: "done" };
  client.sessions.push(
    { ...session, id: "unscheduled", live },
    { id: "assigned", plan: w.plans[0], when: Date.now() },
  );
  w.slots.push(
    {
      ...w.slots[0],
      id: "done",
      attendedAt: Date.now(),
      sessionId: session.id,
    },
    { ...w.slots[0], id: "cancelled", cancelled: true },
  );
  const { open, update } = setup(w, { screen: "Client", client: client.id });
  expect(screen.getByLabelText("1 upcoming")).toBeTruthy();
  expect(screen.getByLabelText("1 assigned")).toBeTruthy();
  expect(screen.getByLabelText("2 attended")).toBeTruthy();
  press("PT session · 60 min");
  expect(open).toHaveBeenCalledWith({ screen: "Booking", id: "slot" });
  press("Start session");
  expect(open).toHaveBeenCalledWith({ screen: "Live", client: client.id });
  press("Pin client");
  expect(update).toHaveBeenCalledWith(
    expect.objectContaining({ id: client.id, pinned: true }),
  );
  press("Unpin client");
  expect(update).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: client.id, pinned: false }),
  );
  press("Latest private note");
  expect(screen.getByText("Add private note")).toBeTruthy();
  press(client.name);
  expect(screen.queryByLabelText("2 attended")).toBeNull();
  press(client.name);
  fireEvent.press(screen.getByLabelText("2 attended"));
  expect(screen.getByText("Unscheduled sessions")).toBeTruthy();
});
test.each(["Former", "Paused", "Pending"])(
  "cannot start live coaching from a %s client profile",
  (status) => {
    const w = seed(),
      client = w.clients[1];
    client.status = status;
    setup(w, { screen: "Client", client: client.id });
    expect(screen.queryByText("Start session")).toBeNull();
    expect(screen.queryByText("Book session")).toBeNull();
  },
);
