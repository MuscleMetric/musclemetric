import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { AttendanceReview } from "@/features/coach/AttendanceReview";
import { adjust, balance } from "@/features/coach/allowance";
import { type Workspace, shift } from "@/features/coach/model";
import { seed } from "@/test-support/coach";

let mockWorkspace: Workspace;
let mockLive: string | undefined;
let mockBusy: boolean;
const mockOpen = jest.fn();
const mockSave = jest.fn();
const mockError = jest.fn();
jest.mock("@/features/coach/store", () => ({
  useCoach: () => ({
    w: mockWorkspace,
    liveSlotId: mockLive,
    open: mockOpen,
    busy: mockBusy,
    save: mockSave,
    run: (promise: Promise<void>, after: () => void) =>
      void promise.then(after).catch(mockError),
  }),
}));
jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock("@expo/vector-icons/Ionicons", () => () => null);

const now = new Date(2025, 0, 17, 18).getTime();
const hour = 3600000;
beforeEach(() => {
  mockWorkspace = seed();
  mockBusy = false;
  mockLive = undefined;
  mockSave.mockResolvedValue(undefined);
  const slot = mockWorkspace.slots[0];
  slot.when = now - hour;
  mockWorkspace.slots.push({
    ...slot,
    id: "earlier",
    client: "self",
    when: now - 2 * hour,
  });
});

test("only today's finished active bookings with no outcome need review", () => {
  const w = mockWorkspace;
  const base = w.slots[0];
  mockLive = "earlier";
  w.slots.push(
    { ...base, id: "yesterday", when: shift(base.when, -1) },
    { ...base, id: "tomorrow", when: shift(base.when, 1) },
    { ...base, id: "ongoing", when: base.when + 1 },
    { ...base, id: "cancelled", cancelled: true },
    { ...base, id: "attended", attendedAt: now },
    { ...base, id: "missed", noShowAt: now },
    { ...base, id: "pending", client: w.clients[2].id },
    { ...base, id: "block", state: "Blocked", client: "" },
    { ...base, id: "availability", state: "Open", client: "" },
  );
  const r = render(<AttendanceReview now={now} />);
  expect(r.getByText("1 pending")).toBeTruthy();
  fireEvent.press(r.getByText("Review attendance"));
  expect(r.getAllByRole("checkbox")).toHaveLength(1);
  expect(
    r.getByRole("checkbox", { checked: false, name: /Maya Bennett/ }),
  ).toBeTruthy();
  expect(r.getByText("Preview attendance (0)")).toBeDisabled();
  r.rerender(<AttendanceReview now={shift(now, 1) - 2 * hour} />);
  expect(r.toJSON()).toBeNull();
});

test("preview lists only selected sessions and saves them together after confirmation", async () => {
  const w = mockWorkspace;
  w.clients[1] = adjust(w.clients[1], 3, "First block");
  const r = render(<AttendanceReview now={now} />);
  fireEvent.press(r.getByText("Review attendance"));
  fireEvent.press(r.getByText("Maya Bennett"));
  fireEvent.press(r.getByText("Preview attendance (1)"));
  expect(r.queryByText("MuscleMetric")).toBeNull();
  expect(r.getByText("Uses 1 session")).toBeTruthy();
  fireEvent.press(r.getByText("Change selection"));
  fireEvent.press(r.getByText("MuscleMetric"));
  fireEvent.press(r.getByText("Preview attendance (2)"));
  expect(mockSave).not.toHaveBeenCalled();
  fireEvent.press(r.getByText("Confirm attendance"));
  await waitFor(() => expect(r.queryByText("Confirm attendance")).toBeNull());
  expect(mockSave).toHaveBeenCalledTimes(1);
  mockWorkspace = mockSave.mock.calls[0][0];
  expect(mockWorkspace.slots.every((s) => s.attendedAt)).toBe(true);
  expect(balance(mockWorkspace, mockWorkspace.clients[1]).remaining).toBe(2);
  expect(mockWorkspace.clients[1].sessions).toEqual(w.clients[1].sessions);
  expect(w.slots.every((s) => !s.attendedAt)).toBe(true);
  r.rerender(<AttendanceReview now={now} />);
  expect(r.toJSON()).toBeNull();
});

test("tracks available uses per client and routes exhausted balances to that booking", () => {
  const w = mockWorkspace;
  const [self, maya] = w.clients;
  w.clients[0] = adjust(adjust(self, 1, "First block"), -1, "Correction");
  w.clients[1] = adjust(maya, 1, "First block");
  w.slots.push({ ...w.slots[0], id: "repeat", when: now - 3 * hour });
  const r = render(<AttendanceReview now={now} />);
  fireEvent.press(r.getByText("Review attendance"));
  fireEvent.press(r.getByText(/No sessions left/));
  expect(mockOpen).toHaveBeenCalledWith({ screen: "Booking", id: "earlier" });
  fireEvent.press(r.getByRole("checkbox", { name: /17:00/ }));
  expect(r.getAllByRole("checkbox")).toHaveLength(1);
  fireEvent.press(r.getByText(/Last session selected elsewhere/));
  expect(mockOpen).toHaveBeenLastCalledWith({
    screen: "Booking",
    id: "repeat",
  });
  fireEvent.press(r.getByRole("checkbox", { checked: true }));
  expect(r.getAllByRole("checkbox")).toHaveLength(2);
  expect(mockSave).not.toHaveBeenCalled();
});

test("failed saves retain the preview and an edited appointment requires a fresh selection", async () => {
  const r = render(<AttendanceReview now={now} />);
  fireEvent.press(r.getByText("Review attendance"));
  fireEvent.press(r.getByText("Maya Bennett"));
  fireEvent.press(r.getByText("Preview attendance (1)"));
  mockBusy = true;
  r.rerender(<AttendanceReview now={now} />);
  expect(r.getByText("Saving…")).toBeDisabled();
  mockBusy = false;
  r.rerender(<AttendanceReview now={now} />);
  mockSave.mockRejectedValueOnce(Error("Offline"));
  fireEvent.press(r.getByText("Confirm attendance"));
  await waitFor(() => expect(mockError).toHaveBeenCalledTimes(1));
  expect(r.getByText("Confirm attendance")).toBeTruthy();
  mockWorkspace = {
    ...mockWorkspace,
    slots: mockWorkspace.slots.map((s) => ({ ...s, when: s.when - hour })),
  };
  r.rerender(<AttendanceReview now={now} />);
  expect(r.queryByText("Confirm attendance")).toBeNull();
  expect(r.getByText("Preview attendance (0)")).toBeDisabled();
});
