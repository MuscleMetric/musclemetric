import React from "react";
import { Alert } from "react-native";
import { fireEvent, render } from "@testing-library/react-native";
import { Booking, Calendar } from "@/features/coach/Calendar";
import { monthStep, weekStart } from "@/features/coach/CalendarDates";
import {
  type Slot,
  type Workspace,
  date,
  midnight,
  shift,
} from "@/features/coach/model";
import type { Page } from "@/features/coach/store";
import { seed } from "@/test-support/coach";

const mockOpen = jest.fn();
const mockSave = jest.fn();
let mockWorkspace: Workspace;
let mockPage: Page;
let mockLive: string | undefined;

jest.mock("@/features/coach/store", () => ({
  useCoach: () => ({
    w: mockWorkspace,
    page: mockPage,
    liveSlotId: mockLive,
    open: mockOpen,
    save: mockSave,
    run: (promise: Promise<void>) => promise,
    remember: (changes: Partial<Page>) => Object.assign(mockPage, changes),
  }),
}));
jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock("@expo/vector-icons/Ionicons", () => () => null);

beforeEach(() => {
  mockWorkspace = seed();
  mockLive = undefined;
  mockPage = { screen: "Booking", id: "slot" };
  const client = mockWorkspace.clients[1];
  client.notes.push("Check wrist position");
  client.sessions.push({
    id: "today",
    when: mockWorkspace.slots[0].when,
    plan: mockWorkspace.plans[1],
  });
});

test("opens appointment preparation with the matching workout and explicit Quick Start", () => {
  const client = mockWorkspace.clients[1];
  const r = render(<Booking />);
  expect(r.getByText("Check wrist position")).toBeTruthy();
  expect(r.getByText("Current 10 · Target 0 kg assistance")).toBeTruthy();
  expect(r.getByText("Last workout")).toBeTruthy();
  fireEvent.press(r.getByText("Start session"));
  expect(mockOpen).toHaveBeenLastCalledWith({
    screen: "Live",
    id: "slot",
    client: client.id,
    assignment: "today",
  });
  fireEvent.press(r.getByText("Second workout"));
  fireEvent.press(r.getByText("Quick Start"));
  fireEvent.press(r.getByText("Start session"));
  expect(mockOpen).toHaveBeenLastCalledWith({
    screen: "Live",
    id: "slot",
    client: client.id,
    assignment: undefined,
  });
  expect(mockSave).not.toHaveBeenCalled();
});

test("offers another pending workout but does not assume it applies today", () => {
  const client = mockWorkspace.clients[1];
  client.sessions[1].when = shift(mockWorkspace.slots[0].when, 1);
  const r = render(<Booking />);
  fireEvent.press(r.getByText("Start session"));
  expect(mockOpen.mock.calls[0][0].assignment).toBeUndefined();
  fireEvent.press(r.getByText("Quick Start"));
  fireEvent.press(r.getByText("Second workout"));
  fireEvent.press(r.getByText("Start session"));
  expect(mockOpen.mock.calls[1][0].assignment).toBe("today");
});

test("resumes without allowing edits and shows linked results after confirmation", () => {
  mockLive = "slot";
  const client = mockWorkspace.clients[1];
  const r = render(<Booking />);
  fireEvent.press(r.getByText("Resume session"));
  expect(mockOpen).toHaveBeenCalledWith(
    expect.objectContaining({ screen: "Live", client: client.id, id: "slot" }),
  );
  expect(r.queryByText("Cancel session")).toBeNull();
  expect(r.queryByText("Reschedule")).toBeNull();
  mockLive = undefined;
  mockWorkspace.slots[0].attendedAt = Date.now();
  mockWorkspace.slots[0].sessionId = client.sessions[0].id;
  r.rerender(<Booking />);
  expect(r.queryByText("Start session")).toBeNull();
  expect(r.queryByText("Cancel session")).toBeNull();
  expect(r.queryByText("Reschedule")).toBeNull();
  expect(r.queryByText("Check wrist position")).toBeNull();
  fireEvent.press(r.getByText("View session results"));
  expect(mockOpen).toHaveBeenLastCalledWith({
    screen: "Workout",
    client: client.id,
    id: client.sessions[0].id,
  });
});

test.each(["Paused", "Former", "Pending"])(
  "withholds live actions and preparation for %s clients",
  (status) => {
    mockWorkspace.clients[1].status = status;
    const r = render(<Booking />);
    expect(r.queryByText("Start session")).toBeNull();
    expect(r.queryByText("Check wrist position")).toBeNull();
  },
);

test("bulk cancellations skip attended and live occurrences", () => {
  const [first] = mockWorkspace.slots;
  const later = (id: string, days: number): Slot => ({
    ...first,
    id,
    when: shift(first.when, days),
  });
  mockWorkspace.slots.push(
    { ...later("done", 7), attendedAt: Date.now() },
    later("live", 14),
    later("future", 21),
  );
  mockLive = "live";
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  try {
    const r = render(<Booking />);
    fireEvent.press(r.getByText("End series from here (2)"));
    alert.mock.calls[0][2]
      ?.find((b) => b.text === "Confirm cancellation")
      ?.onPress?.();
    const saved = mockSave.mock.calls[0][0] as Workspace;
    expect(saved.slots.filter((s) => s.cancelled).map((s) => s.id)).toEqual([
      "slot",
      "future",
    ]);
  } finally {
    alert.mockRestore();
  }
});

test("week and month paging stay in context, a Sunday belongs to the previous Monday", () => {
  const sunday = +new Date(2027, 0, 31);
  expect(weekStart(sunday)).toBe(+new Date(2027, 0, 25));
  expect(monthStep(sunday, 1)).toBe(+new Date(2027, 1, 28));
  expect(monthStep(+new Date(2024, 2, 31), -1)).toBe(+new Date(2024, 1, 29));
  mockPage = { screen: "Calendar", section: "Week", query: String(sunday) };
  const r = render(<Calendar />);
  fireEvent.press(r.getByLabelText("Next week"));
  expect(mockPage).toMatchObject({
    section: "Week",
    query: String(shift(sunday, 7)),
  });
  r.rerender(<Calendar />);
  fireEvent.press(r.getByLabelText(date(shift(sunday, 3))));
  expect(mockPage).toMatchObject({
    section: "Day",
    query: String(shift(sunday, 3)),
  });
  mockPage = { screen: "Calendar", section: "Month", query: String(sunday) };
  r.rerender(<Calendar />);
  fireEvent.press(r.getByLabelText("Next month"));
  expect(mockPage).toMatchObject({
    section: "Month",
    query: String(+new Date(2027, 1, 28)),
  });
});

test("a block crossing midnight appears once and never leaks cancelled sessions into day view", () => {
  const day = midnight();
  mockPage = { screen: "Calendar", query: String(day) };
  const slot = mockWorkspace.slots[0];
  mockWorkspace.slots = [
    { ...slot, cancelled: true, when: day + 3600000 },
    { ...slot, id: "block", client: "", when: day - 1800000, state: "Blocked" },
  ];
  const r = render(<Calendar />);
  expect(r.getByText("Time blocked")).toBeTruthy();
  expect(r.queryByText("Maya Bennett")).toBeNull();
  fireEvent.press(r.getByText("Agenda"));
  r.rerender(<Calendar />);
  fireEvent.press(r.getByText("Cancelled"));
  r.rerender(<Calendar />);
  expect(r.getByText("Maya Bennett")).toBeTruthy();
  fireEvent.press(r.getByText("Maya Bennett"));
  expect(mockOpen).toHaveBeenCalledWith({ screen: "Booking", id: "slot" });
});
