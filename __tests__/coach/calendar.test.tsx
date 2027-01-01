import React from "react";
import { Alert } from "react-native";
import { fireEvent, render, renderHook } from "@testing-library/react-native";
import {
  AddBooking,
  Booking,
  Calendar,
  useBooking,
} from "@/features/coach/Calendar";
import { createWorkspace } from "@/features/coach/workspace";
import { shift, type Client, type Workspace } from "@/features/coach/model";
import type { Dialog } from "@/features/coach/ui";

const mockEdit = jest.fn<void, [Dialog]>();
const mockOpen = jest.fn();
const mockSave = jest.fn<Promise<void>, [Workspace]>();
let mockWorkspace: Workspace;
let mockSlotId: string;

jest.mock("@/features/coach/store", () => ({
  useCoach: () => ({
    w: mockWorkspace,
    page: { id: mockSlotId },
    edit: mockEdit,
    remember: jest.fn(),
    open: mockOpen,
    save: mockSave,
    run: (work: Promise<void>) => work,
  }),
}));
jest.mock("@/lib/useAppTheme", () => ({
  useAppTheme: () => ({ scheme: "light" }),
}));
jest.mock("@/features/coach/feedback", () => ({
  feedback: jest.fn(),
  useReducedMotion: () => false,
}));
jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("expo-linear-gradient", () => ({
  LinearGradient: jest.requireActual("react-native").View,
}));

beforeEach(() => {
  mockWorkspace = createWorkspace("MuscleMetric");
  mockSlotId = "";
  mockSave.mockImplementation(async (w) => {
    mockWorkspace = JSON.parse(JSON.stringify(w));
  });
});

function currentDialog() {
  const dialog = mockEdit.mock.calls.at(-1)![0];
  const values = Object.fromEntries(
    dialog.fields.map((field) => [
      field.key,
      field.value ?? field.choices?.[0] ?? "",
    ]),
  );
  return { dialog, values };
}

function appointment(client?: Client) {
  const { result } = renderHook(useBooking);
  result.current(client);
  return currentDialog();
}

test("books the owner directly from their client record in one step", async () => {
  const [owner] = mockWorkspace.clients;
  const { dialog, values } = appointment(owner);
  expect(dialog.hint).toBe(owner.name);
  expect(
    dialog.fields.filter((f) => !f.show || f.show(values)).map((f) => f.key),
  ).toEqual(["when", "minutes", "service", "location", "frequency"]);
  await dialog.save(values);
  const [slot] = mockWorkspace.slots;
  expect(slot).toMatchObject({
    client: owner.id,
    state: "Booked",
    location: "",
    minutes: 60,
  });
  expect(slot).not.toHaveProperty("price");
  expect(slot).not.toHaveProperty("bundle");
  expect(mockOpen).toHaveBeenCalledWith({ screen: "Booking", id: slot.id });
  mockSlotId = slot.id;
  const r = render(<Booking />);
  expect(r.getByText(owner.name)).toBeTruthy();
  expect(r.queryByText(/payment|price|credit|fee|£/i)).toBeNull();
});

test("distinguishes active clients sharing a name and excludes inactive clients", async () => {
  const [owner] = mockWorkspace.clients;
  mockWorkspace.clients.push(
    { ...owner, id: "other-client" },
    { ...owner, id: "pending", status: "Pending" },
    { ...owner, id: "former", status: "Former" },
  );
  const { dialog, values } = appointment();
  const choices = dialog.fields.find((f) => f.key === "client")!.choices!;
  expect(choices).toHaveLength(2);
  expect(choices[0]).not.toBe(choices[1]);
  await expect(dialog.save(values)).rejects.toThrow("active client");
  await dialog.save({ ...values, client: choices[1] });
  expect(mockWorkspace.slots[0]).toMatchObject({
    client: "other-client",
    state: "Booked",
  });
});

test("with no active client, the coach can still open or block time and is guided to Clients", async () => {
  mockWorkspace.clients[0].status = "Former";
  const calendar = render(
    <>
      <AddBooking />
      <Calendar />
    </>,
  );
  fireEvent.press(calendar.getByText("View clients"));
  expect(mockOpen).toHaveBeenCalledWith({ screen: "Clients" });
  fireEvent.press(calendar.getByText("Add"));
  const { dialog, values } = currentDialog();
  expect(dialog.fields.find((f) => f.key === "type")?.choices).toEqual([
    "Open slot",
    "Block time",
  ]);
  await dialog.save(values);
  mockSlotId = mockWorkspace.slots[0].id;
  const screen = render(<Booking />);
  expect(screen.getByText(/Activate a client/)).toBeTruthy();
  expect(screen.queryByText("Book this slot")).toBeNull();
  const another = appointment();
  await another.dialog.save({ ...another.values, type: "Block time" });
  expect(mockWorkspace.slots.map((s) => s.state)).toEqual(["Open", "Blocked"]);
  expect(mockWorkspace.slots.every((s) => !s.client)).toBe(true);
});

test.each(["client", "calendar"])(
  "books exactly one open occurrence from %s without duplicating the slot",
  async (from) => {
    const initial = appointment();
    await initial.dialog.save({
      ...initial.values,
      type: "Open slot",
      frequency: "Weekly",
      count: "2",
      location: "Gym",
    });
    const [slot, later] = mockWorkspace.slots;
    if (from === "client") {
      const { dialog, values } = appointment(mockWorkspace.clients[0]);
      await dialog.save({ ...values, type: "Use open slot" });
    } else {
      mockSlotId = slot.id;
      const screen = render(<Booking />);
      fireEvent.press(screen.getByText("Book this slot"));
      const { dialog, values } = currentDialog();
      await dialog.save(values);
    }
    const saved = mockWorkspace.slots.find((s) => s.id === slot.id)!;
    expect(mockWorkspace.slots).toHaveLength(2);
    expect(saved).toMatchObject({
      state: "Booked",
      client: "self",
      when: slot.when,
      location: "Gym",
    });
    expect(saved.series).not.toBe(later.series);
    expect(mockWorkspace.slots).toContainEqual(later);
    const conflict = appointment();
    await expect(
      conflict.dialog.save({ ...conflict.values, when: String(slot.when) }),
    ).rejects.toThrow("already booked");
    expect(mockSave).toHaveBeenCalledTimes(2);
  },
);

test("ending a series from its second session frees later dates and preserves the first", async () => {
  const { dialog, values } = appointment();
  await dialog.save({ ...values, frequency: "Weekly", count: "3" });
  const [first, second, third] = mockWorkspace.slots;
  expect(second.when).toBe(shift(first.when, 7));
  expect(third.when).toBe(shift(first.when, 14));
  expect(new Set(mockWorkspace.slots.map((slot) => slot.series)).size).toBe(1);
  mockSlotId = second.id;
  const confirmation = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  try {
    const screen = render(<Booking />);
    fireEvent.press(screen.getByText("End series from here (2)"));
    expect(mockSave).toHaveBeenCalledTimes(1);
    confirmation.mock.calls
      .at(-1)![2]!
      .find((button) => button.text === "Confirm cancellation")!.onPress!();
    expect(mockWorkspace.slots.map((slot) => Boolean(slot.cancelled))).toEqual([
      false,
      true,
      true,
    ]);
    const another = appointment();
    await another.dialog.save({ ...another.values, when: String(second.when) });
    expect(mockWorkspace.slots.filter((s) => !s.cancelled)).toHaveLength(2);
  } finally {
    confirmation.mockRestore();
  }
});

test("rescheduling one occurrence preserves its ID and leaves later sessions untouched", async () => {
  const { dialog, values } = appointment();
  await dialog.save({ ...values, frequency: "Fortnightly", count: "2" });
  const [first, second] = mockWorkspace.slots;
  mockSlotId = first.id;
  const screen = render(<Booking />);
  fireEvent.press(screen.getByText("Change this occurrence"));
  const move = mockEdit.mock.calls.at(-1)![0];
  await expect(
    move.save({ when: String(second.when), location: "Gym" }),
  ).rejects.toThrow("already booked");
  await move.save({ when: String(shift(first.when, 1)), location: "Gym" });
  expect(
    mockWorkspace.slots.find((slot) => slot.id === first.id),
  ).toMatchObject({
    when: shift(first.when, 1),
    location: "Gym",
    series: first.series,
  });
  expect(mockWorkspace.slots.find((slot) => slot.id === second.id)).toEqual(
    second,
  );
});

test("ending an ongoing block frees the future while preserving elapsed time and subsequent blocks", () => {
  const now = Date.now();
  const block = {
    id: "block",
    series: "series",
    client: "",
    state: "Blocked",
    service: "Unavailable",
    location: "",
    when: now - 595000,
    minutes: 1440,
  };
  const later = { ...block, id: "later", when: shift(now, 7) };
  mockSlotId = block.id;
  mockWorkspace.slots = [block, later];
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  try {
    const r = render(<Booking />);
    fireEvent.press(r.getByText("End block now"));
    expect(mockSave).not.toHaveBeenCalled();
    alert.mock.calls.at(-1)![2]!.find((button) => button.text === "End block")!
      .onPress!();
    expect(mockWorkspace.slots[0]).toMatchObject({ ...block, minutes: 10 });
    expect(mockWorkspace.slots[1]).toEqual(later);
  } finally {
    alert.mockRestore();
  }
});

test("previews clashes and only skips unavailable repeats after explicit confirmation", async () => {
  const initial = appointment();
  const when = shift(+initial.values.when, 7);
  await initial.dialog.save({ ...initial.values, when: String(when) });
  const owner = mockWorkspace.clients[0];
  // One held by the original appointment and two available for this series.
  owner.sessionLedger = [
    { at: Date.now(), id: "start", reason: "Initial", delta: 3 },
  ];
  const { dialog, values } = appointment(owner);
  const v = {
    ...values,
    frequency: "Weekly",
    count: "3",
    when: initial.values.when,
  };
  const preview = render(<>{dialog.preview?.(v)}</>);
  expect(preview.getByText("2 of 3 available")).toBeTruthy();
  expect(preview.getByText("Clash")).toBeTruthy();
  expect(preview.getByText(/Next free time/)).toBeTruthy();
  expect(dialog.fields.find((f) => f.key === "overLimit")?.show?.(v)).toBe(
    false,
  );
  expect(
    dialog.fields
      .find((f) => f.key === "overLimit")
      ?.show?.({ ...v, count: "4" }),
  ).toBe(true);
  await expect(dialog.save(v)).rejects.toThrow(/already booked/);
  expect(mockWorkspace.slots).toHaveLength(1);
  await dialog.save({ ...v, conflicts: "Skip clashes" });
  expect(mockWorkspace.slots.map((s) => s.when)).toEqual([
    when,
    +v.when,
    shift(when, 7),
  ]);
  expect(mockWorkspace.slots[1].series).toBe(mockWorkspace.slots[2].series);
  expect(mockWorkspace.slots[0].series).not.toBe(mockWorkspace.slots[1].series);
});
