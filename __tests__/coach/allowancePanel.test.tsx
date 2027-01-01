import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { AllowancePanel } from "@/features/coach/AllowancePanel";
import { adjust, recordVisit } from "@/features/coach/allowance";
import { type Client, date } from "@/features/coach/model";
import { Context, type Store } from "@/features/coach/store";
import { Form, type Dialog } from "@/features/coach/ui";
import { seed } from "@/test-support/coach";

jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock("@/lib/authContext", () => ({}));
jest.mock("@/lib/supabase", () => ({}));
jest.mock("expo-router", () => ({}));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: jest.requireActual("react-native").View,
  SafeAreaView: jest.requireActual("react-native").View,
}));

function setup(prepare: (client: Client) => Client = (c) => c) {
  const w = seed();
  const initial = prepare(w.clients[1]);
  const save = jest.fn().mockResolvedValue(undefined);
  function Page() {
    const [client, set] = React.useState(initial);
    const [dialog, edit] = React.useState<Dialog>();
    const store: Store = {
      w: {
        ...w,
        clients: w.clients.map((c) => (c.id === client.id ? client : c)),
      },
      page: { screen: "Client", client: client.id, id: "Bookings" },
      edit,
      busy: false,
      open: jest.fn(),
      remember: jest.fn(),
      back: jest.fn(),
      save: jest.fn(),
      run: jest.fn(),
      update: async (next) => {
        await save(next);
        set(next);
      },
    };
    return (
      <Context.Provider value={store}>
        {dialog ? (
          <Form dialog={dialog} close={() => edit(undefined)} />
        ) : (
          <AllowancePanel client={client} />
        )}
      </Context.Provider>
    );
  }
  render(<Page />);
  return save;
}

const press = (name: string) =>
  fireEvent.press(screen.getByRole("button", { name }));
const enter = (label: string, text: string) =>
  fireEvent.changeText(screen.getByLabelText(label), text);

test("first setup preserves a failed entry, then adds the balance and reserves the client's existing booking", async () => {
  const save = setup();
  save.mockRejectedValueOnce(new Error("Save failed"));
  expect(screen.queryByText(/0 sessions remaining/)).toBeNull();
  fireEvent.press(screen.getByText("Add sessions"));
  enter("Number of sessions", "4");
  press("Add sessions");
  expect(await screen.findByText("Save failed")).toBeTruthy();
  expect(screen.getByDisplayValue("4")).toBeTruthy();
  press("Add sessions");
  expect(await screen.findByText("4 sessions remaining")).toBeTruthy();
  expect(screen.getByText("1 reserved · 3 available")).toBeTruthy();
  expect(save.mock.calls[1][0].sessionLedger).toHaveLength(1);
  expect(save.mock.calls[1][0].sessionLedger[0].delta).toBe(4);
});

test("a removal needs a whole count and reason, then shows a timestamped correction and booking shortfall", async () => {
  const save = setup((c) => adjust(c, 1, "First visit"));
  press("Remove sessions");
  enter("Number of sessions", "1");
  press("Remove sessions");
  expect(await screen.findByText(/complete .*Reason/)).toBeTruthy();
  enter("Reason", "Correction");
  for (const invalid of ["-1", "0", "0.5", "1e1"]) {
    enter("Number of sessions", invalid);
    press("Remove sessions");
    expect(await screen.findByText(/whole number/)).toBeTruthy();
  }
  expect(save).not.toHaveBeenCalled();
  enter("Number of sessions", "1");
  press("Remove sessions");
  expect(await screen.findByText("0 sessions remaining")).toBeTruthy();
  expect(
    screen.getByText("1 session booked beyond this balance."),
  ).toBeTruthy();
  fireEvent.press(screen.getByText("History"));
  expect(screen.getByText("Correction")).toBeTruthy();
  expect(screen.getByText("-1")).toBeTruthy();
  expect(screen.getByText("First visit")).toBeTruthy();
  const entry = save.mock.calls[0][0].sessionLedger[0];
  expect(screen.getAllByText(date(entry.at, true)).length).toBeGreaterThan(0);
  fireEvent.press(screen.getByText("History"));
  expect(screen.queryByText("Correction")).toBeNull();
});

test("an owed session offsets new sessions and keeps the earlier attendance history", async () => {
  setup((c) => {
    let current = adjust(c, 4, "Initial four");
    for (let i = 0; i < 5; i++)
      current = recordVisit(current, "live:" + i, Date.now(), "owed");
    return current;
  });
  expect(screen.getByText("1 session owed")).toBeTruthy();
  expect(screen.queryByText("Remove sessions")).toBeNull();
  press("Add sessions");
  enter("Number of sessions", "2");
  enter("Reason", "New block");
  press("Add sessions");
  await waitFor(() =>
    expect(screen.getByText("1 session remaining")).toBeTruthy(),
  );
  fireEvent.press(screen.getByText("History"));
  expect(screen.getByText("New block")).toBeTruthy();
  expect(screen.getByText("Session owed")).toBeTruthy();
  expect(screen.queryByText("Initial four")).toBeNull();
  press("Earlier changes");
  expect(screen.getByText("Initial four")).toBeTruthy();
});

test.each(["Paused", "Former"])(
  "%s clients retain history without adjustment actions",
  (status) => {
    setup((c) => ({ ...adjust(c, 3, "Existing allowance"), status }));
    expect(screen.queryByText("Add sessions")).toBeNull();
    expect(screen.queryByText("Remove sessions")).toBeNull();
    fireEvent.press(screen.getByText("History"));
    expect(screen.getByText("Existing allowance")).toBeTruthy();
  },
);
