import React from "react";
import { render, fireEvent, waitFor } from "@testing-library/react-native";
import { OutdoorSetScreen } from "@/features/cardio/OutdoorSetScreen";
import { pauseRecorder, finishRecorder } from "@/features/cardio/recorder";
import { getTheme } from "@/ui/tokens/theme";
import { useAppTheme } from "@/lib/useAppTheme";
import type { Run } from "@/features/cardio/runMetrics";

jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));
jest.mock("expo-live-activity", () => ({}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock("@/features/cardio/recorder", () => ({ pauseRecorder: jest.fn(), finishRecorder: jest.fn() }));
jest.mock("@/features/cardio/runStore", () => ({}));
jest.mock("@/ui", () => jest.requireActual("@/ui/buttons/Button"));
jest.mock("@/lib/useAppTheme", () => ({ useAppTheme: jest.fn() }));
beforeEach(() => jest.mocked(useAppTheme).mockReturnValue(getTheme("light")));

test("shows recent GPS pace and logs the measured set back to the workout", async () => {
  const now = Date.now();
  const run = { owner: "owner", id: "run", activeSince: now - 300000, accumulatedMs: 0, leg: 1,
    workoutSet: { name: "Outdoor Run" }, points: [
      { time: now - 10000, leg: 1, meters: 475 }, { time: now, leg: 1, meters: 500 },
    ],
  } as Run;
  const view = render(<OutdoorSetScreen run={run} />);
  expect(view.getByLabelText("Current pace 6:40 min/km")).toBeTruthy();
  expect(view.getByLabelText("Distance 0.50 km")).toBeTruthy();
  fireEvent.press(view.getByText("Pause"));
  await waitFor(() => expect(pauseRecorder).toHaveBeenCalledWith("owner", "run"));
  view.rerender(<OutdoorSetScreen run={{ ...run, activeSince: null, accumulatedMs: 300000 }} />);
  expect(view.getByLabelText("Active time 5:00")).toBeTruthy();
  fireEvent.press(view.getByText("Finish exercise"));
  fireEvent.press(view.getByText("Easy"));
  fireEvent.press(view.getByText("Save set and return to workout"));
  await waitFor(() => expect(finishRecorder).toHaveBeenCalledWith("owner", "run", "easy", null));
});

it.each(["light", "dark"] as const)("keeps live and unselected review text legible in %s mode", scheme => {
  const theme = getTheme(scheme);
  jest.mocked(useAppTheme).mockReturnValue(theme);
  const run = { owner: "owner", id: "run", activeSince: null, accumulatedMs: 60000,
    workoutSet: { name: "Outdoor Run" }, points: [{ meters: 200 }] } as Run;
  const view = render(<OutdoorSetScreen run={run} />);
  const foreground = scheme === "dark" ? "#fff" : "#000";
  expect(view.getByTestId("outdoor-recording")).toHaveStyle({ backgroundColor: scheme === "dark" ? "#000" : "#fff" });
  expect(view.getByText("0.20")).toHaveStyle({ color: foreground });
  fireEvent.press(view.getByText("Finish exercise"));
  expect(view.getByText("Run type")).toHaveStyle({ color: foreground });
  expect(view.getByText("Tempo")).toHaveStyle({ color: theme.colors.text });
  expect(view.getByText("4")).toHaveStyle({ color: theme.colors.text });
  fireEvent.press(view.getByText("Tempo"));
  expect(view.getByText("Tempo")).toHaveStyle({ color: "#FFFFFF" });
});
