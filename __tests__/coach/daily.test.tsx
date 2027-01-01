import React from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import { Today, Insights } from "@/features/coach/Today";
import { shift, midnight, type Workspace } from "@/features/coach/model";
import { seed } from "@/test-support/coach";

let mockWorkspace: Workspace;
let mockLive: string | undefined;
const mockOpen = jest.fn();
jest.mock("@/features/coach/store", () => ({
  useCoach: () => ({ w: mockWorkspace, open: mockOpen, liveSlotId: mockLive }),
}));
jest.mock("@/features/coach/Clients", () => ({
  useNewClient: () => jest.fn(),
  sectionFor: jest.fn(),
}));
jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock("@expo/vector-icons/Ionicons", () => () => null);

const now = new Date(2026, 11, 31, 15).getTime();
const hour = 3600000;
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(now);
  mockWorkspace = seed();
  mockWorkspace.clients[1].sessions = [];
  mockWorkspace.slots[0].when = shift(now, 1);
  mockLive = undefined;
});
afterEach(() => {
  jest.useRealTimers();
});

test("a quiet day shows the date, actionable queue and tomorrow's preparation without empty counters", () => {
  const tomorrow = mockWorkspace.slots[0];
  mockWorkspace.slots.push({
    ...tomorrow,
    id: "cancelled",
    when: now,
    cancelled: true,
  });
  const r = render(<Today />);
  expect(r.getByText("Thursday 31 December")).toBeTruthy();
  expect(r.queryByText("Today")).toBeNull();
  expect(r.queryByText("Attended")).toBeNull();
  expect(r.queryByText("Upcoming")).toBeNull();
  expect(r.queryByText("To review")).toBeNull();
  expect(r.getByText("Review queue")).toBeTruthy();
  fireEvent.press(r.getByText("Prepare tomorrow"));
  expect(mockOpen).toHaveBeenCalledWith({ screen: "Booking", id: tomorrow.id });
  fireEvent.press(r.getByText("View day"));
  expect(mockOpen).toHaveBeenCalledWith({
    screen: "Calendar",
    query: String(midnight(tomorrow.when)),
  });
  act(() => {
    jest.advanceTimersByTime(9 * hour);
  });
  expect(r.getByText("Friday 1 January")).toBeTruthy();
  expect(r.getByLabelText("Upcoming, 1")).toBeTruthy();
  expect(r.getByLabelText("Attended, 0/1")).toBeTruthy();
});

test("a day with unfinished attendance or live work never claims completion", () => {
  const slot = mockWorkspace.slots[0];
  slot.when = now - 2 * hour;
  const r = render(<Today />);
  expect(r.queryByText(/Well done/)).toBeNull();
  fireEvent.press(r.getByText("Review booking"));
  expect(mockOpen).toHaveBeenCalledWith({ screen: "Booking", id: slot.id });
  mockLive = slot.id;
  r.rerender(<Today />);
  expect(r.getByText("Resume session")).toBeTruthy();
  expect(r.queryByText(/Well done/)).toBeNull();
  mockLive = undefined;
  slot.attendedAt = now;
  r.rerender(<Today />);
  expect(r.getByText(/Well done/)).toBeTruthy();
  fireEvent.press(r.getByText("Plan tomorrow"));
  expect(mockOpen).toHaveBeenCalledWith({
    screen: "Calendar",
    query: String(shift(midnight(now), 1)),
  });
});

test("a tomorrow booking appears in this week's Insights before attendance, including at New Year", () => {
  const r = render(<Insights />);
  expect(r.getByLabelText("Booked, 1")).toBeTruthy();
  expect(r.getByLabelText("Upcoming, 1")).toBeTruthy();
  expect(r.getByLabelText("Attended, 0")).toBeTruthy();
  expect(r.getByText(/1 booked · 1 upcoming/)).toBeTruthy();
  fireEvent.press(r.getByText("Month"));
  expect(r.getByText("December 2026")).toBeTruthy();
  expect(r.getByLabelText("Booked, 0")).toBeTruthy();
  expect(r.getByText(/Next booking · outside this month/)).toBeTruthy();
  fireEvent.press(r.getByLabelText("Next month"));
  expect(r.getByText("January 2027")).toBeTruthy();
  expect(r.getByLabelText("Booked, 1")).toBeTruthy();
  fireEvent.press(r.getByText("This month"));
  expect(r.getByText("December 2026")).toBeTruthy();
});

test("period totals separate attended visits, no-shows, cancellations and availability", () => {
  const s = mockWorkspace.slots[0];
  mockWorkspace.slots.push(
    { ...s, id: "done", when: now - 2 * hour, attendedAt: now },
    { ...s, id: "cancel", when: now - 3 * hour, cancelled: true },
    { ...s, id: "missed", when: now - hour, noShowAt: now },
    { ...s, id: "open", state: "Open", client: "", when: now + hour },
    { ...s, id: "next", when: shift(now, 7) },
  );
  const r = render(<Insights />);
  expect(r.getByLabelText("Booked, 3")).toBeTruthy();
  expect(r.getByLabelText("Upcoming, 1")).toBeTruthy();
  expect(r.getByLabelText("Attended, 1")).toBeTruthy();
  expect(r.getByText(/1 cancelled · 1 no-show/)).toBeTruthy();
  fireEvent.press(r.getByLabelText("Next week"));
  expect(r.getByLabelText("Booked, 1")).toBeTruthy();
  expect(r.getByLabelText("Attended, 0")).toBeTruthy();
});
