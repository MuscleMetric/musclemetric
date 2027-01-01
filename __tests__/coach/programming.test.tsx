import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { seed } from "@/test-support/coach";
import { FormBuilder, Workout } from "@/features/coach/Library";
import { midnight, prescription, shift } from "@/features/coach/model";
import { Programmes } from "@/features/coach/Programmes";
import { Context, Store } from "@/features/coach/store";
import { Dialog, Values } from "@/features/coach/ui";

jest.mock("@/lib/authContext", () => ({ useAuth: jest.fn() }));
jest.mock("expo-router", () => ({ useRouter: jest.fn() }));
jest.mock("expo-haptics", () => ({}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/useAppTheme", () => ({
  useAppTheme: () => ({ scheme: "light" }),
}));
jest.mock("@expo/vector-icons/Ionicons", () => () => null);
jest.mock("expo-linear-gradient", () => ({
  LinearGradient: jest.requireActual<typeof import("react-native")>("react-native").View,
}));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: jest.requireActual("react-native").View,
  SafeAreaView: jest.requireActual<typeof import("react-native")>("react-native").View,
}));
jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock("@/features/coach/History", () => ({ LinkPersonal: () => null }));

function fixture() {
  let dialog: Dialog;
  const store: Store = {
    w: seed(),
    page: { screen: "Library" },
    open: jest.fn(),
    back: jest.fn(),
    remember: jest.fn(),
    edit: (d) => {
      dialog = d;
    },
    save: async (next) => {
      store.w = next;
    },
    update: async (client) => {
      store.w = {
        ...store.w,
        clients: store.w.clients.map((c) => (c.id === client.id ? client : c)),
      };
    },
    run: (promise) => {
      void promise;
    },
    busy: false,
  };
  const wrap = (screen: React.ReactNode) => (
    <Context.Provider value={{ ...store }}>{screen}</Context.Provider>
  );
  function submit(overrides: Values = {}) {
    const values = Object.fromEntries(dialog.fields.map((field) => [
      field.key,
      field.value ?? field.choices?.[0] ?? "",
    ]));
    return dialog.save({ ...values, ...overrides });
  }
  return { store, wrap, submit, dialog: () => dialog };
}

test("assigns a multiweek programme to the selected client with a shared name and rejects duplicate dates", async () => {
  const { store, wrap, submit, dialog } = fixture();
  const [self, ...clients] = store.w.clients;
  const duplicate = { ...self, id: "other" };
  store.w.clients = [self, duplicate, ...clients];
  const original = store.w.plans;
  const r = render(wrap(<Programmes query="" />));
  fireEvent.press(r.getByText("Assign"));
  const choices = dialog().fields.find((field) => field.key === "client")!.choices!;
  expect(choices[0]).not.toEqual(choices[1]);
  await submit({ client: choices[1], weeks: "2" });
  const sessions = store.w.clients[1].sessions;
  expect(store.w.clients[0].sessions).toHaveLength(0);
  expect(sessions).toHaveLength(6);
  expect(sessions[0].when).toBe(midnight());
  expect(sessions[3].when).toBe(shift(sessions[0].when, 7));
  expect(sessions[3].seriesId).toBe(sessions[0].seriesId);
  expect(store.w.plans).toBe(original);
  r.rerender(wrap(<Programmes query="" />));
  fireEvent.press(r.getByText("Assign"));
  await expect(submit({ client: choices[1] })).rejects.toThrow(/already scheduled/);
});

test("logs changed performance and reviews it while retaining the assignment target", async () => {
  const { store, wrap, submit } = fixture();
  const client = store.w.clients.find((c) => c.id !== "self")!;
  const plan = store.w.plans[0];
  const target = prescription(plan.exercises[0]);
  client.sessions = [{ id: "training-test", plan, when: midnight() }];
  store.page = { screen: "Workout", client: client.id, id: "training-test" };
  const r = render(wrap(<Workout />));
  fireEvent.press(r.getByText("Log as client"));
  await expect(submit({ feedback0: "Substituted" })).rejects.toThrow(/Describe what/);
  await submit({ feedback0: "Discomfort", actual0: "2 × 4 at 20 kg", note: "Shoulder discomfort" });
  r.rerender(wrap(<Workout />));
  expect(r.getByText("Target · " + target)).toBeTruthy();
  expect(r.getByText("2 × 4 at 20 kg")).toBeTruthy();
  expect(r.getByText("Discomfort reported")).toBeTruthy();
  fireEvent.press(r.getByText("Mark reviewed"));
  r.rerender(wrap(<Workout />));
  expect(r.getByText(/^Reviewed ·/)).toBeTruthy();
  expect(store.w.clients.find((c) => c.id === client.id)?.sessions[0].plan).toBe(plan);
});

test("edits a copied form independently and keeps the optional marker consistent", async () => {
  const { store, wrap, submit } = fixture();
  const original = store.w.forms[0];
  store.page = { screen: "Form", id: original.id };
  const r = render(wrap(<FormBuilder />));
  fireEvent.press(r.getByText("Duplicate"));
  await submit({ title: original.title + " copy" });
  store.page.id = store.w.forms.at(-1)!.id;
  r.rerender(wrap(<FormBuilder />));
  fireEvent.press(r.getByText("Add question"));
  await submit({ text: "How was your sleep? *", required: "Optional" });
  expect(store.w.forms.at(-1)!.questions.at(-1)).toBe("How was your sleep?");
  expect(store.w.forms[0]).toBe(original);
  expect(original.questions).not.toContain("How was your sleep?");
});

test("edits later repeats while preserving completed sessions and individual overrides", async () => {
  const { store, wrap, submit } = fixture();
  const client = store.w.clients[0];
  const plan = store.w.plans[0];
  const when = midnight();
  const makeSession = (i: number) => ({
    id: String(i),
    seriesId: "weekly",
    when: shift(when, 7 * i),
    plan,
  });
  const selected = makeSession(0);
  const later = makeSession(1);
  const completed = { ...makeSession(2), completed: when };
  const override = {
    ...makeSession(3),
    plan: { ...plan, id: "override", notes: "Independent session" },
  };
  const conflict = {
    id: "conflict",
    plan: store.w.plans[1],
    when: later.when,
  };
  client.sessions = [selected, later, completed, override, conflict];
  store.page = { screen: "Workout", client: client.id, id: selected.id };
  const r = render(wrap(<Workout />));
  fireEvent.press(r.getByText("Edit this session"));
  await expect(
    submit({ scope: "This and 1 later", title: conflict.plan.title }),
  ).rejects.toThrow(/Already scheduled/);
  await submit({ scope: "This and 1 later", notes: "Updated series" });
  const sessions = store.w.clients[0].sessions;
  expect(sessions.slice(0, 2).map((s) => s.plan.notes)).toEqual([
    "Updated series",
    "Updated series",
  ]);
  expect(sessions.map((s) => s.when)).toEqual(client.sessions.map((s) => s.when));
  expect(sessions[2]).toBe(completed);
  expect(sessions[3]).toBe(override);
  expect(store.w.plans[0]).toBe(plan);
});
