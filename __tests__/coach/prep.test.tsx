import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { BookingActivity, SessionPrep } from "@/features/coach/SessionPrep";
import { seed } from "@/test-support/coach";

const mockOpen = jest.fn();
jest.mock("@/features/coach/store", () => ({
  useCoach: () => ({ open: mockOpen }),
}));
jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock("@expo/vector-icons/Ionicons", () => () => null);

test("labels focus independently of the active goal and opens private notes on the correct client", () => {
  const w = seed(),
    client = w.clients[1];
  client.focus = "Build endurance";
  client.notes = [
    "Sat, 3 Jan · 14:30\nUse neutral grip.\nAsk about last week.",
    "Earlier note",
  ];
  const r = render(<SessionPrep client={client} slot={w.slots[0]} />);
  expect(r.getByText("Client focus")).toBeTruthy();
  expect(r.getByText("Build endurance")).toBeTruthy();
  expect(r.getByText("Active goal")).toBeTruthy();
  expect(r.getByText("Sat, 3 Jan · 14:30")).toBeTruthy();
  expect(
    r.getByText(/Use neutral grip\.\s+Ask about last week\./),
  ).toBeTruthy();
  expect(r.queryByText("Earlier note")).toBeNull();
  fireEvent.press(r.getByText("Private coach note"));
  expect(mockOpen).toHaveBeenCalledWith({
    screen: "Client",
    client: client.id,
    id: "Notes",
  });
});

test("keeps the focus label without a goal and Quick Start works without history", () => {
  const w = seed(),
    client = w.clients[1];
  client.goals = [];
  client.sessions = [];
  const r = render(<SessionPrep client={client} slot={w.slots[0]} />);
  expect(r.getByText("Client focus")).toBeTruthy();
  expect(r.getByText(client.focus)).toBeTruthy();
  expect(r.queryByText("Active goal")).toBeNull();
  expect(r.queryByText("Last workout")).toBeNull();
  fireEvent.press(r.getByText("Start session"));
  expect(mockOpen).toHaveBeenCalledWith({
    screen: "Live",
    id: "slot",
    client: client.id,
    assignment: undefined,
  });
});

test("surfaces relevant feedback before expanding the previous workout and separates the prescription", () => {
  const w = seed(),
    client = w.clients[1],
    slot = w.slots[0];
  client.sessions.unshift({
    id: "next",
    when: slot.when,
    plan: { ...w.plans[1], notes: "Ask about wrist first" },
  });
  const r = render(<SessionPrep client={client} slot={slot} />);
  expect(r.getByText("Ask about wrist first")).toBeTruthy();
  expect(r.getByText("Discomfort reported · Assisted pull-up")).toBeTruthy();
  expect(r.queryByText("2 sets")).toBeNull();
  fireEvent.press(
    r.getByRole("button", { name: "Previous results", expanded: false }),
  );
  expect(r.getByText("2 sets")).toBeTruthy();
  fireEvent.press(
    r.getByRole("button", { name: "Previous results", expanded: true }),
  );
  expect(r.queryByText("2 sets")).toBeNull();
  fireEvent.press(r.getByText("Planned exercises"));
  expect(r.getByText("4 × 6")).toBeTruthy();
  fireEvent.press(r.getByText("Upper strength"));
  expect(mockOpen).toHaveBeenCalledWith({
    screen: "Workout",
    client: client.id,
    id: "session",
  });
});

test("retains added exercises, notes and both strength and cardio in the latest results", () => {
  const w = seed(),
    client = w.clients[1],
    previous = client.sessions[0];
  previous.results = undefined;
  previous.live = {
    id: "log",
    started: Date.now() - 300000,
    seconds: 300,
    exercises: [
      {
        target: { ...w.plans[0].exercises[0], name: "Additional press" },
        sets: [{ reps: "6", weight: "12.5", done: true }],
        note: "Good control",
      },
      {
        target: {
          ...w.plans[0].exercises[0],
          name: "Treadmill",
          logging: "cardio",
        },
        sets: [
          {
            reps: "",
            weight: "",
            done: true,
            cardio: { distance: "4.5", minutes: "25", seconds: "15" },
          },
        ],
        note: "",
      },
    ],
  };
  const r = render(<SessionPrep client={client} slot={w.slots[0]} />);
  fireEvent.press(r.getByText("Previous results"));
  expect(r.getByText("Additional press")).toBeTruthy();
  expect(r.getByText("12.5 kg × 6")).toBeTruthy();
  expect(r.getByText("Good control")).toBeTruthy();
  expect(r.getByText(/4.5 km · 25:15/)).toBeTruthy();
});

test("booking activity preserves rescheduling times, older entries and empty history", () => {
  const slot = seed().slots[0];
  const r = render(<BookingActivity slot={slot} />);
  expect(r.toJSON()).toBeNull();
  const message = "Moved from Sat, 3 Jan · 16:00 to Sun, 4 Jan · 09:00";
  slot.audit = [
    "Fri, 2 Jan · 08:35 · " + message,
    "Thu, 1 Jan · 09:45 · Booked",
    "Older free text",
  ];
  r.rerender(<BookingActivity slot={slot} />);
  expect(r.getByText(message)).toBeTruthy();
  expect(r.getByText("Fri, 2 Jan · 08:35")).toBeTruthy();
  expect(r.queryByText("Session booked")).toBeNull();
  fireEvent.press(r.getByText("Earlier changes (2)"));
  expect(r.getByText("Session booked")).toBeTruthy();
  expect(r.getByText("Older free text")).toBeTruthy();
});
